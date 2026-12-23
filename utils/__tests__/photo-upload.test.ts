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

it('tries again when the connection stalls instead of failing', async () => {
  mockUpload.mockImplementationOnce(never).mockResolvedValue({ error: null });
  const uploading = uploadToStorage('file://a.jpg', 'ana');
  await jest.advanceTimersByTimeAsync(65_000);

  expect(await uploading).toMatch(/^https:\/\/x\/ana\//);
  // The same file, so a late first try does no harm.
  const paths = mockUpload.mock.calls.map(([path]) => path);
  expect(paths).toEqual([paths[0], paths[0]]);
});

it('gives up in the end, so that the user can decide', async () => {
  mockUpload.mockImplementation(never);
  const uploading = expect(uploadToStorage('file://a.jpg', 'ana')).rejects.toThrow('timeout');
  await jest.advanceTimersByTimeAsync(5 * 60_000);
  await uploading;
  expect(mockUpload).toHaveBeenCalledTimes(4);
});
