import { Directory, File, Paths } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

import type { DraftPhoto, DraftPosition } from '@/store/issue-draft';

import { compressImage } from './photo-upload';

/** Enough for the AI to read a street scene. A larger copy only costs time and data. */
const AI_PHOTO_SIZE = 1024;
const AI_PHOTO_QUALITY = 0.7;

const getFolder = () => new Directory(Paths.document, 'issue-draft-photos');

export const getDraftPhotoUri = (photo: DraftPhoto): string =>
  new File(getFolder(), photo.fileName).uri;

/** Keeps a compressed copy without metadata, so the photo survives closing the app. */
export async function saveDraftPhoto(
  source: { uri: string; width: number },
  position: DraftPosition | null,
): Promise<DraftPhoto> {
  const compressed = new File(await compressImage(source.uri, source.width));
  const folder = getFolder();
  if (!folder.exists) folder.create({ intermediates: true });

  const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const fileName = `${id}.jpg`;
  await compressed.move(new File(folder, fileName));
  return { id, fileName, position, uploadedUrl: null };
}

export function deleteDraftPhoto(photo: DraftPhoto): void {
  try {
    const file = new File(getFolder(), photo.fileName);
    if (file.exists) file.delete();
  } catch (err) {
    console.warn('[draft-photos] Delete failed:', err);
  }
}

/** A small JPEG copy as base64, for the AI. */
export async function readPhotoForAi(photo: DraftPhoto): Promise<string> {
  const uri = getDraftPhotoUri(photo);
  const { width, height } = await ImageManipulator.manipulate(uri).renderAsync();
  const context = ImageManipulator.manipulate(uri);
  if (Math.max(width, height) > AI_PHOTO_SIZE) {
    context.resize(width > height ? { width: AI_PHOTO_SIZE } : { height: AI_PHOTO_SIZE });
  }
  const image = await context.renderAsync();
  const { base64 } = await image.saveAsync({
    base64: true,
    compress: AI_PHOTO_QUALITY,
    format: SaveFormat.JPEG,
  });
  if (!base64) throw new Error('The photo could not be read');
  return base64;
}
