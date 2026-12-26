import AsyncStorage from '@react-native-async-storage/async-storage';
import { Asset, requestPermissionsAsync } from 'expo-media-library';
import { Platform } from 'react-native';

import { PHOTOS_IN_GALLERY_KEY } from '@/constants/storage-keys';
import type { IssuePhotoResponse } from '@/types/issues';

import { preparePetitionPhotoFiles } from './petition-photos';

/** Enough for some hundreds of reports; older ones are forgotten and may be saved once more. */
const REMEMBERED_PHOTOS = 500;

/** The person did not let the app add photos to the gallery. */
export class GalleryPermissionError extends Error {
  name = 'GalleryPermissionError';
}

/**
 * Only an iPhone needs the photos in its gallery: there, a mail app other than Apple's takes
 * no files from Civiti, so the person attaches them by hand. Android attaches them in any mail app.
 */
export const canSaveToGallery = (): boolean => Platform.OS === 'ios';

/**
 * The app may only add to the gallery, not look into it, so it keeps its own list of what
 * it has put there. Without it, the petition to each authority would save the photos again.
 */
async function readSavedIds(): Promise<string[]> {
  try {
    const stored = await AsyncStorage.getItem(PHOTOS_IN_GALLERY_KEY);
    const ids: unknown = stored ? JSON.parse(stored) : [];
    return Array.isArray(ids) ? ids.filter((id) => typeof id === 'string') : [];
  } catch (err) {
    console.warn('[gallery-photos] Reading the saved photos failed:', err);
    return [];
  }
}

/** How many of these photos the app has already put in the gallery. */
export async function countPhotosInGallery(photos: readonly IssuePhotoResponse[]): Promise<number> {
  const saved = new Set(await readSavedIds());
  return photos.filter((photo) => saved.has(photo.id)).length;
}

/**
 * Puts the photos of a report in the gallery, as small JPEGs without metadata, and asks for
 * the permission to add photos when the person has not answered yet.
 *
 * Photos that are already there are left alone, unless `again` is true: the person may have
 * deleted them. Resolves to how many of these photos are in the gallery now; a photo that
 * could not be downloaded or saved is not counted and can be tried again.
 *
 * Rejects with a `GalleryPermissionError` when the person said no.
 */
export async function savePhotosToGallery(
  photos: readonly IssuePhotoResponse[],
  { again = false }: { again?: boolean } = {},
): Promise<number> {
  const { granted } = await requestPermissionsAsync(true);
  if (!granted) throw new GalleryPermissionError('Adding photos to the gallery is not allowed');

  const remembered = await readSavedIds();
  const inGallery = new Set(again ? [] : remembered);
  // All of them go through here, because the name of a file comes from its place among them.
  const files = await preparePetitionPhotoFiles(photos);

  const added: string[] = [];
  for (const [index, { id }] of photos.entries()) {
    const file = files[index];
    if (!file || inGallery.has(id)) continue;
    try {
      await Asset.create(file);
      inGallery.add(id);
      added.push(id);
    } catch (err) {
      console.warn('[gallery-photos] Photo', id, 'could not be saved:', err);
    }
  }

  if (added.length > 0) {
    const ids = [...remembered.filter((id) => !added.includes(id)), ...added].slice(-REMEMBERED_PHOTOS);
    await AsyncStorage.setItem(PHOTOS_IN_GALLERY_KEY, JSON.stringify(ids)).catch((err) =>
      console.warn('[gallery-photos] Remembering the saved photos failed:', err),
    );
  }
  return photos.filter((photo) => inGallery.has(photo.id)).length;
}
