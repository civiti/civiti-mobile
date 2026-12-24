import { uploadToStorage } from '../photo-upload';

const mockUpload = jest.fn();
jest.mock('@/services/auth', () => ({
  supabase: {
    storage: {
      from: () => ({
        upload: mockUpload,
        getPublicUrl: (path: string) => ({ data: { publicUrl: `https://x/${path}` } }),
      }),
    },
  },
}));
jest.mock('expo-image-manipulator', () => ({}));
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
