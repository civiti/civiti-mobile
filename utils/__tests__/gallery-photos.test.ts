import AsyncStorage from '@react-native-async-storage/async-storage';
import { Asset, requestPermissionsAsync } from 'expo-media-library';
import { Platform } from 'react-native';

import { PHOTOS_IN_GALLERY_KEY } from '@/constants/storage-keys';

import {
  canSaveToGallery,
  countPhotosInGallery,
  GalleryPermissionError,
  getRunningSave,
  savePhotosToGallery,
} from '../gallery-photos';
import { preparePetitionPhotoFiles } from '../petition-photos';

jest.mock('expo-media-library', () => ({
  Asset: { create: jest.fn() },
  requestPermissionsAsync: jest.fn(),
}));
jest.mock('../petition-photos', () => ({ preparePetitionPhotoFiles: jest.fn() }));

const photo = (id: string) => ({ id, url: `https://x/${id}.jpg`, description: null, isPrimary: false, createdAt: '' });
const photos = [photo('p1'), photo('p2'), photo('p3')];
const fileOf = (id: string) => `file:///cache/petition-photos/1/${id}/fotografie.jpg`;
const created = () => jest.mocked(Asset.create).mock.calls.map(([file]) => file);

beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  jest.mocked(requestPermissionsAsync).mockResolvedValue({ granted: true } as never);
  // Like the real one: a photo that is not wanted has no file.
  jest
    .mocked(preparePetitionPhotoFiles)
    .mockImplementation(async (all, isWanted = () => true) =>
      all.map((one) => (isWanted(one) ? fileOf(one.id) : null)),
    );
  jest.mocked(Asset.create).mockResolvedValue({} as never);
});
afterEach(() => jest.restoreAllMocks());

it('asks only for the permission to add photos, and puts every photo in the gallery', async () => {
  await expect(savePhotosToGallery(photos)).resolves.toBe(3);

  // true: add only. The app never looks into the person's gallery.
  expect(requestPermissionsAsync).toHaveBeenCalledWith(true);
  expect(created()).toEqual(['p1', 'p2', 'p3'].map(fileOf));
  await expect(countPhotosInGallery(photos)).resolves.toBe(3);
});

it('saves nothing when the person does not allow it', async () => {
  jest.mocked(requestPermissionsAsync).mockResolvedValue({ granted: false, canAskAgain: false } as never);

  await expect(savePhotosToGallery(photos)).rejects.toBeInstanceOf(GalleryPermissionError);
  expect(preparePetitionPhotoFiles).not.toHaveBeenCalled();
  expect(Asset.create).not.toHaveBeenCalled();
  await expect(countPhotosInGallery(photos)).resolves.toBe(0);
});

it('does not save the photos again for the petition to the next authority', async () => {
  await savePhotosToGallery(photos);
  jest.mocked(Asset.create).mockClear();

  await expect(savePhotosToGallery(photos)).resolves.toBe(3);
  expect(Asset.create).not.toHaveBeenCalled();
});

it('saves them again when the person asks, because they may have deleted them', async () => {
  await savePhotosToGallery(photos);
  jest.mocked(Asset.create).mockClear();

  await expect(savePhotosToGallery(photos, { again: true })).resolves.toBe(3);
  expect(created()).toEqual(['p1', 'p2', 'p3'].map(fileOf));
  // Each photo is remembered once.
  expect(JSON.parse((await AsyncStorage.getItem(PHOTOS_IN_GALLERY_KEY))!)).toEqual(['p1', 'p2', 'p3']);
});

it('does not take a photo for saved when saving it again failed', async () => {
  await savePhotosToGallery(photos);
  // The person deleted them from the gallery and asks again; this time p2 does not get there.
  jest.mocked(Asset.create).mockReset();
  jest
    .mocked(Asset.create)
    .mockResolvedValueOnce({} as never)
    .mockRejectedValueOnce(new Error('no space'))
    .mockResolvedValue({} as never);

  await expect(savePhotosToGallery(photos, { again: true })).resolves.toBe(2);
  await expect(countPhotosInGallery(photos)).resolves.toBe(2);

  jest.mocked(Asset.create).mockClear();
  await expect(savePhotosToGallery(photos)).resolves.toBe(3);
  expect(created()).toEqual([fileOf('p2')]);
});

it('forgets them all when saving again brought none, and leaves other reports alone', async () => {
  await savePhotosToGallery([...photos, photo('other')]);
  jest.mocked(preparePetitionPhotoFiles).mockResolvedValueOnce([null, null, null]);

  await expect(savePhotosToGallery(photos, { again: true })).resolves.toBe(0);
  await expect(countPhotosInGallery(photos)).resolves.toBe(0);
  await expect(countPhotosInGallery([photo('other')])).resolves.toBe(1);
});

it('saves each photo once when two saves are asked for at the same time', async () => {
  const [first, second] = await Promise.all([savePhotosToGallery(photos), savePhotosToGallery(photos)]);

  expect([first, second]).toEqual([3, 3]);
  expect(created()).toEqual(['p1', 'p2', 'p3'].map(fileOf));
});

it('keeps the photos of two reports that are saved at the same time', async () => {
  const other = [photo('q1'), photo('q2')];
  await Promise.all([savePhotosToGallery(photos), savePhotosToGallery(other)]);

  await expect(countPhotosInGallery(photos)).resolves.toBe(3);
  await expect(countPhotosInGallery(other)).resolves.toBe(2);
});

it('saves again after a save that was not allowed', async () => {
  jest.mocked(requestPermissionsAsync).mockResolvedValueOnce({ granted: false } as never);
  await expect(savePhotosToGallery(photos)).rejects.toBeInstanceOf(GalleryPermissionError);

  await expect(savePhotosToGallery(photos)).resolves.toBe(3);
});

it('counts only what reached the gallery, and tries the rest the next time', async () => {
  // p1 could not be downloaded, and the gallery refuses p3.
  jest.mocked(preparePetitionPhotoFiles).mockResolvedValueOnce([null, fileOf('p2'), fileOf('p3')]);
  jest.mocked(Asset.create).mockResolvedValueOnce({} as never).mockRejectedValueOnce(new Error('no space'));

  await expect(savePhotosToGallery(photos)).resolves.toBe(1);
  await expect(countPhotosInGallery(photos)).resolves.toBe(1);

  jest.mocked(Asset.create).mockClear();
  await expect(savePhotosToGallery(photos)).resolves.toBe(3);
  expect(created()).toEqual([fileOf('p1'), fileOf('p3')]);
});

it('does not download again the photos that are in the gallery', async () => {
  await savePhotosToGallery([photo('p1')]);
  const asked: [string, boolean][] = [];
  jest.mocked(preparePetitionPhotoFiles).mockImplementationOnce(async (all, isWanted = () => true) =>
    all.map((one) => {
      asked.push([one.id, isWanted(one)]);
      return isWanted(one) ? fileOf(one.id) : null;
    }),
  );
  jest.mocked(Asset.create).mockClear();

  await expect(savePhotosToGallery(photos)).resolves.toBe(3);

  // All three are given, for their file names, and only the missing two are fetched.
  expect(asked).toEqual([
    ['p1', false],
    ['p2', true],
    ['p3', true],
  ]);
  expect(created()).toEqual([fileOf('p2'), fileOf('p3')]);
});

it('tells when a save is under way, however it ends', async () => {
  expect(getRunningSave()).toBeNull();

  jest.mocked(requestPermissionsAsync).mockResolvedValueOnce({ granted: false } as never);
  const refused = savePhotosToGallery(photos);
  const allowed = savePhotosToGallery(photos);
  const running = getRunningSave();
  expect(running).not.toBeNull();

  await expect(refused).rejects.toBeInstanceOf(GalleryPermissionError);
  // It waits for the last of them, and a refused one does not make it fail.
  await running;
  await expect(allowed).resolves.toBe(3);
  expect(getRunningSave()).toBeNull();
});

it('counts the photos of each report by themselves', async () => {
  await savePhotosToGallery([photo('p1')]);
  await expect(countPhotosInGallery([photo('p1'), photo('other')])).resolves.toBe(1);
  await expect(countPhotosInGallery([])).resolves.toBe(0);
});

it('starts over when what it remembered cannot be read', async () => {
  await AsyncStorage.setItem(PHOTOS_IN_GALLERY_KEY, '{not a list');
  await expect(countPhotosInGallery(photos)).resolves.toBe(0);
  await expect(savePhotosToGallery(photos)).resolves.toBe(3);
});

it('forgets the oldest photos, so that the list stays small', async () => {
  const old = Array.from({ length: 500 }, (_, index) => `old-${index}`);
  await AsyncStorage.setItem(PHOTOS_IN_GALLERY_KEY, JSON.stringify(old));

  await savePhotosToGallery([photo('p1')]);

  const remembered: string[] = JSON.parse((await AsyncStorage.getItem(PHOTOS_IN_GALLERY_KEY))!);
  expect(remembered).toHaveLength(500);
  expect(remembered[0]).toBe('old-1');
  expect(remembered.at(-1)).toBe('p1');
});

it('is offered only on an iPhone: Android attaches the photos in any mail app', () => {
  expect(canSaveToGallery()).toBe(true);
  jest.replaceProperty(Platform, 'OS', 'android');
  expect(canSaveToGallery()).toBe(false);
});
