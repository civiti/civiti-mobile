import { ImageManipulator } from 'expo-image-manipulator';

import { deleteDraftPhoto, getDraftPhotoUri, readPhotoForAi, saveDraftPhoto } from '../draft-photos';

/** What is on the phone. */
const mockFiles = new Set<string>();
jest.mock('expo-file-system', () => {
  class Entry {
    uri: string;
    constructor(...parts: (string | { uri: string })[]) {
      this.uri = parts.map((part) => (typeof part === 'string' ? part : part.uri)).join('/');
    }
    get exists() {
      return mockFiles.has(this.uri);
    }
  }
  return {
    Paths: { cache: { uri: 'file:///cache' }, document: { uri: 'file:///documents' } },
    Directory: class extends Entry {
      create = () => undefined;
    },
    File: class extends Entry {
      delete = () => mockFiles.delete(this.uri);
      move = async (to: { uri: string }) => {
        mockFiles.delete(this.uri);
        mockFiles.add(to.uri);
      };
    },
  };
});
jest.mock('expo-image-manipulator', () => ({
  SaveFormat: { JPEG: 'jpeg' },
  ImageManipulator: { manipulate: jest.fn() },
}));
jest.mock('@/services/auth', () => ({ supabase: {} }));

const saveAsync = jest.fn(async () => {
  mockFiles.add('file:///cache/copy.jpg');
  return { uri: 'file:///cache/copy.jpg', base64: 'abc' };
});

beforeEach(() => {
  mockFiles.clear();
  const context = {
    resize: () => context,
    renderAsync: async () => ({ width: 4032, height: 3024, saveAsync }),
  };
  jest.mocked(ImageManipulator.manipulate).mockReturnValue(context as never);
});

it('leaves only the compressed copy of a photo on the phone', async () => {
  mockFiles.add('file:///cache/Camera/shot.jpg');
  const photo = await saveDraftPhoto({ uri: 'file:///cache/Camera/shot.jpg', width: 4032 });
  expect([...mockFiles]).toEqual([getDraftPhotoUri(photo)]);

  expect(await readPhotoForAi(photo)).toBe('abc');
  expect([...mockFiles]).toEqual([getDraftPhotoUri(photo)]);

  deleteDraftPhoto(photo);
  expect([...mockFiles]).toEqual([]);
});

it('leaves no original with its place behind when it cannot be compressed', async () => {
  saveAsync.mockRejectedValueOnce(new Error('damaged'));
  mockFiles.add('file:///cache/Camera/shot.jpg');
  await expect(saveDraftPhoto({ uri: 'file:///cache/Camera/shot.jpg', width: 4032 })).rejects.toThrow('damaged');
  expect([...mockFiles]).toEqual([]);
});

it('never deletes a file that is not its own', async () => {
  mockFiles.add('file:///pictures/holiday.jpg');
  await saveDraftPhoto({ uri: 'file:///pictures/holiday.jpg', width: 100 });
  expect(mockFiles).toContain('file:///pictures/holiday.jpg');
});
