import { ImageManipulator } from 'expo-image-manipulator';

import { saveSmallerJpeg, uploadToStorage } from '../photo-upload';

const mockUpload = jest.fn();
const mockRemove = jest.fn(async (_paths: string[]) => ({ error: null }));
jest.mock('@/services/auth', () => ({
  supabase: {
    storage: {
      from: () => ({
        upload: mockUpload,
        remove: mockRemove,
        getPublicUrl: (path: string) => ({ data: { publicUrl: `https://x/${path}` } }),
      }),
    },
  },
}));
jest.mock('expo-image-manipulator', () => ({
  SaveFormat: { JPEG: 'jpeg' },
  ImageManipulator: { manipulate: jest.fn() },
}));
jest.mock('expo-file-system', () => ({
  Paths: { cache: { uri: 'file://cache' } },
  File: class {
    arrayBuffer = async () => new ArrayBuffer(8);
  },
}));

const never = () => new Promise(() => undefined);

beforeEach(() => {
  jest.useFakeTimers();
  mockUpload.mockReset();
  mockRemove.mockClear();
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
});
afterEach(() => jest.useRealTimers());

it('tries again after an error, with the same file', async () => {
  mockUpload.mockResolvedValueOnce({ error: new Error('offline') }).mockResolvedValue({ error: null });
  const uploading = uploadToStorage('file://a.jpg', 'ana');
  await jest.advanceTimersByTimeAsync(2000);

  expect(await uploading).toMatch(/^https:\/\/x\/ana\//);
  const paths = mockUpload.mock.calls.map(([path]) => path);
  expect(paths).toEqual([paths[0], paths[0]]);
});

it('waits for a slow connection instead of starting from zero', async () => {
  mockUpload.mockImplementation(
    () => new Promise((resolve) => setTimeout(() => resolve({ error: null }), 170_000)),
  );
  const uploading = uploadToStorage('file://a.jpg', 'ana');
  await jest.advanceTimersByTimeAsync(170_000);
  expect(await uploading).toMatch(/^https/);
  expect(mockUpload).toHaveBeenCalledTimes(1);
});

it('gives up when the connection stalls, so that the user can decide', async () => {
  mockUpload.mockImplementation(never);
  const uploading = expect(uploadToStorage('file://a.jpg', 'ana')).rejects.toThrow('timeout');
  await jest.advanceTimersByTimeAsync(185_000);
  await uploading;
  expect(mockUpload).toHaveBeenCalledTimes(1);
});

it('gives all attempts together no more time than a single one', async () => {
  mockUpload
    .mockImplementationOnce(
      () => new Promise((resolve) => setTimeout(() => resolve({ error: new Error('lost') }), 170_000)),
    )
    .mockImplementation(never);
  const uploading = expect(uploadToStorage('file://a.jpg', 'ana')).rejects.toThrow('timeout');
  await jest.advanceTimersByTimeAsync(180_000);
  await uploading;
  expect(mockUpload).toHaveBeenCalledTimes(2);
});

it('does not start again when the time ends while it waits', async () => {
  mockUpload.mockImplementation(
    () => new Promise((resolve) => setTimeout(() => resolve({ error: new Error('lost') }), 179_500)),
  );
  const uploading = expect(uploadToStorage('file://a.jpg', 'ana')).rejects.toThrow('lost');
  await jest.advanceTimersByTimeAsync(185_000);
  await uploading;
  expect(mockUpload).toHaveBeenCalledTimes(1);
});

it('leaves no photo behind that arrives after it gave up', async () => {
  mockUpload.mockImplementation(
    () => new Promise((resolve) => setTimeout(() => resolve({ error: null }), 200_000)),
  );
  const uploading = expect(uploadToStorage('file://a.jpg', 'ana')).rejects.toThrow('timeout');
  await jest.advanceTimersByTimeAsync(185_000);
  await uploading;
  expect(mockRemove).not.toHaveBeenCalled();
  await jest.advanceTimersByTimeAsync(20_000);
  expect(mockRemove.mock.calls).toEqual([[[mockUpload.mock.calls[0][0]]]]);
});

it('deletes nothing when every attempt was refused', async () => {
  mockUpload.mockResolvedValue({ error: new Error('offline') });
  const uploading = expect(uploadToStorage('file://a.jpg', 'ana')).rejects.toThrow('offline');
  await jest.advanceTimersByTimeAsync(60_000);
  await uploading;
  expect(mockUpload).toHaveBeenCalledTimes(4);
  expect(mockRemove).not.toHaveBeenCalled();
});

describe('a smaller JPEG copy', () => {
  const resize = jest.fn();
  const saveAsync = jest.fn(async () => ({ uri: 'file://cache/copy.jpg' }));
  const photoOf = (width: number, height: number) => {
    const context = {
      resize: (size: object) => {
        resize(size);
        return context;
      },
      renderAsync: async () => ({ width, height, saveAsync }),
    };
    jest.mocked(ImageManipulator.manipulate).mockReturnValue(context as never);
  };
  beforeEach(() => {
    resize.mockClear();
    saveAsync.mockClear();
  });

  it.each([
    ['wide', 4032, 3024, { width: 1600 }],
    ['tall', 3024, 4032, { height: 1600 }],
  ])('limits the longer side of a %s photo', async (_shape, width, height, size) => {
    photoOf(width, height);
    await saveSmallerJpeg('file://a.heic', { maxSide: 1600, quality: 0.8 });

    expect(resize.mock.calls).toEqual([[size]]);
    expect(saveAsync).toHaveBeenCalledWith({ base64: false, compress: 0.8, format: 'jpeg' });
  });

  it('never enlarges a photo, and still saves it as a JPEG', async () => {
    photoOf(1600, 1200);
    await expect(saveSmallerJpeg('file://a.png', { maxSide: 1600, quality: 0.8 })).resolves.toEqual({
      uri: 'file://cache/copy.jpg',
    });

    expect(resize).not.toHaveBeenCalled();
    expect(saveAsync).toHaveBeenCalledWith({ base64: false, compress: 0.8, format: 'jpeg' });
  });
});
