import { File } from 'expo-file-system';

import type { IssuePhotoResponse } from '@/types/issues';

import { isEnoughToSend, preparePetitionPhotoFiles, preparePetitionPhotos } from '../petition-photos';
import { saveSmallerJpeg } from '../photo-upload';

/** What is on the phone. */
const mockFiles = new Set<string>();
const mockFolders = new Set<string>();
jest.mock('expo-file-system', () => {
  class Entry {
    uri: string;
    constructor(...parts: (string | { uri: string })[]) {
      this.uri = parts.map((part) => (typeof part === 'string' ? part : part.uri)).join('/');
    }
    get name() {
      return this.uri.slice(this.uri.lastIndexOf('/') + 1);
    }
    get exists() {
      return [...mockFiles, ...mockFolders].some((uri) => uri === this.uri || uri.startsWith(`${this.uri}/`));
    }
    delete() {
      for (const all of [mockFiles, mockFolders]) {
        for (const uri of [...all]) {
          if (uri === this.uri || uri.startsWith(`${this.uri}/`)) all.delete(uri);
        }
      }
    }
  }
  class MockDirectory extends Entry {
    create = () => mockFolders.add(this.uri);
    list() {
      const names = new Set(
        [...mockFiles]
          .filter((uri) => uri.startsWith(`${this.uri}/`))
          .map((uri) => uri.slice(this.uri.length + 1).split('/')[0]),
      );
      return [...names].map((name) => new MockDirectory(this, name));
    }
  }
  class MockFile extends Entry {
    static downloadFileAsync = jest.fn();
    async move(to: { uri: string }) {
      mockFiles.delete(this.uri);
      mockFiles.add(to.uri);
    }
  }
  return {
    Paths: { cache: { uri: 'file:///cache' } },
    Directory: MockDirectory,
    File: MockFile,
  };
});
jest.mock('../photo-upload', () => ({
  saveSmallerJpeg: jest.fn(),
  deleteTemporaryFile: jest.fn((uri: string) => mockFiles.delete(uri)),
}));
jest.mock('@/services/auth', () => ({ supabase: {} }));

const DAY_MS = 24 * 60 * 60 * 1000;
const TODAY = 20_000;
const root = 'file:///cache/petition-photos';

const photo = (id: string, url: string | null = `https://x.supabase.co/storage/issue-photos/u1/${id}.jpg`) =>
  ({ id, url, description: null, isPrimary: false, createdAt: '' }) satisfies IssuePhotoResponse;

let copies = 0;
beforeEach(() => {
  jest.clearAllMocks();
  mockFiles.clear();
  mockFolders.clear();
  copies = 0;
  jest.spyOn(Date, 'now').mockReturnValue(TODAY * DAY_MS + 1000);
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  jest.mocked(File.downloadFileAsync).mockImplementation(async (_url, destination) => {
    // As on a phone, a file cannot be written into a folder that is not there.
    const folder = destination.uri.slice(0, destination.uri.lastIndexOf('/'));
    if (!mockFolders.has(folder)) throw new Error(`No such folder: ${folder}`);
    mockFiles.add(destination.uri);
    return destination as File;
  });
  jest.mocked(saveSmallerJpeg).mockImplementation(async () => {
    const uri = `file:///cache/ImageManipulator/copy-${++copies}.jpg`;
    mockFiles.add(uri);
    return { uri } as Awaited<ReturnType<typeof saveSmallerJpeg>>;
  });
});
afterEach(() => jest.restoreAllMocks());

it('keeps one small JPEG for each photo, named as the authority will see it', async () => {
  const uris = await preparePetitionPhotos([photo('p1'), photo('p2', 'https://civiti.ro/media/big.PNG?v=2')]);

  expect(uris).toEqual([
    `${root}/${TODAY}/p1/fotografie-1.jpg`,
    `${root}/${TODAY}/p2/fotografie-2.jpg`,
  ]);
  // Nothing else stays on the phone: not the downloads, not the copies of the compression.
  expect([...mockFiles].sort()).toEqual(uris);
  expect(jest.mocked(File.downloadFileAsync).mock.calls.map(([url, to]) => [url, (to as File).uri])).toEqual([
    ['https://x.supabase.co/storage/issue-photos/u1/p1.jpg', `${root}/${TODAY}/p1/original.jpg`],
    ['https://civiti.ro/media/big.PNG?v=2', `${root}/${TODAY}/p2/original.PNG`],
  ]);
  expect(saveSmallerJpeg).toHaveBeenCalledWith(`${root}/${TODAY}/p1/original.jpg`, { maxSide: 1600, quality: 0.8 });
});

it('does not download again what it has from the petition to another authority', async () => {
  const first = await preparePetitionPhotos([photo('p1')]);
  const second = await preparePetitionPhotos([photo('p1')]);

  expect(second).toEqual(first);
  expect(File.downloadFileAsync).toHaveBeenCalledTimes(1);
});

it('downloads a photo once when it is asked for twice at the same time', async () => {
  const [first, second] = await Promise.all([
    preparePetitionPhotos([photo('p1')]),
    preparePetitionPhotos([photo('p1')]),
  ]);

  expect(second).toEqual(first);
  expect(File.downloadFileAsync).toHaveBeenCalledTimes(1);
});

it('leaves out a photo that cannot be downloaded or read, and keeps the others', async () => {
  jest.mocked(File.downloadFileAsync).mockImplementationOnce(async () => {
    throw new Error('UnableToDownload: 404');
  });
  jest.mocked(saveSmallerJpeg).mockImplementationOnce(async () => {
    throw new Error('not an image');
  });

  // p1 fails to download; p2 downloads but cannot be read; p3 has no address.
  const uris = await preparePetitionPhotos([photo('p1'), photo('p2'), photo('p3', null), photo('p4')]);

  expect(uris).toEqual([`${root}/${TODAY}/p4/fotografie-4.jpg`]);
  expect([...mockFiles]).toEqual(uris);

  // The next try downloads the failed ones again.
  await expect(preparePetitionPhotos([photo('p1')])).resolves.toEqual([`${root}/${TODAY}/p1/fotografie-1.jpg`]);
});

// The gallery save tells which photo each file is by its place.
it('keeps the place of a photo that could not be prepared', async () => {
  jest.mocked(File.downloadFileAsync).mockImplementationOnce(async () => {
    throw new Error('UnableToDownload: 404');
  });

  const files = await preparePetitionPhotoFiles([photo('p1'), photo('p2'), photo('p3', null), photo('p4')]);

  expect(files).toEqual([
    null,
    `${root}/${TODAY}/p2/fotografie-2.jpg`,
    null,
    `${root}/${TODAY}/p4/fotografie-4.jpg`,
  ]);
  await expect(preparePetitionPhotoFiles([])).resolves.toEqual([]);
});

it('fetches only the photos that are wanted, and keeps the names of the others free', async () => {
  const files = await preparePetitionPhotoFiles(
    [photo('p1'), photo('p2'), photo('p3')],
    ({ id }) => id !== 'p2',
  );

  expect(files).toEqual([`${root}/${TODAY}/p1/fotografie-1.jpg`, null, `${root}/${TODAY}/p3/fotografie-3.jpg`]);
  expect(File.downloadFileAsync).toHaveBeenCalledTimes(2);
});

it('reads a photo whose address has no ending as a JPEG', async () => {
  await preparePetitionPhotos([photo('p1', 'https://cdn.example/photo?id=7')]);
  expect((jest.mocked(File.downloadFileAsync).mock.calls[0][1] as File).uri).toBe(`${root}/${TODAY}/p1/original.jpg`);
});

it('leaves nothing behind when the copy cannot be put in its place', async () => {
  const move = jest.spyOn(File.prototype, 'move').mockRejectedValueOnce(new Error('disk full') as never);

  await expect(preparePetitionPhotos([photo('p1')])).resolves.toEqual([]);
  expect([...mockFiles]).toEqual([]);
  move.mockRestore();
});

it('fetches two photos at a time, so that a slow connection brings at least some', async () => {
  let running = 0;
  let most = 0;
  jest.mocked(File.downloadFileAsync).mockImplementation(async (_url, destination) => {
    most = Math.max(most, ++running);
    await new Promise((resolve) => setTimeout(resolve, 5));
    running -= 1;
    mockFiles.add(destination.uri);
    return destination as File;
  });

  const uris = await preparePetitionPhotos(['p1', 'p2', 'p3', 'p4', 'p5'].map((id) => photo(id)));

  expect(most).toBe(2);
  expect(uris.map((uri) => uri.slice(uri.lastIndexOf('/') + 1))).toEqual([
    'fotografie-1.jpg',
    'fotografie-2.jpg',
    'fotografie-3.jpg',
    'fotografie-4.jpg',
    'fotografie-5.jpg',
  ]);
});

describe('a download on a bad connection', () => {
  /** A download that only ends when it is given up, and reports progress when told to. */
  let progress = () => undefined as void;
  beforeEach(() => {
    jest.useFakeTimers();
    jest.mocked(File.downloadFileAsync).mockImplementation(
      (_url, _to, options) =>
        new Promise((_, reject) => {
          progress = () => options?.onProgress?.({ bytesWritten: 1, totalBytes: -1 });
          options?.signal?.addEventListener('abort', () => reject(new Error('AbortError')));
        }),
    );
  });
  afterEach(() => jest.useRealTimers());

  it('is given up when nothing arrives for 20 seconds', async () => {
    const result = preparePetitionPhotos([photo('p1')]);
    await jest.advanceTimersByTimeAsync(19_000);
    progress();
    await jest.advanceTimersByTimeAsync(19_000);
    expect(jest.mocked(File.downloadFileAsync).mock.calls[0][2]?.signal?.aborted).toBe(false);

    await jest.advanceTimersByTimeAsync(1_000);
    await expect(result).resolves.toEqual([]);
  });

  it('is given up after a minute and a half, however slowly it still goes', async () => {
    const result = preparePetitionPhotos([photo('p1')]);
    for (let seconds = 0; seconds < 80; seconds += 10) {
      await jest.advanceTimersByTimeAsync(10_000);
      progress();
    }
    expect(jest.mocked(File.downloadFileAsync).mock.calls[0][2]?.signal?.aborted).toBe(false);

    await jest.advanceTimersByTimeAsync(10_000);
    await expect(result).resolves.toEqual([]);
  });
});

it('removes the photos of earlier days, but not the ones a draft of yesterday may still need', async () => {
  mockFiles.add(`${root}/${TODAY - 2}/old/fotografie-1.jpg`);
  mockFiles.add(`${root}/${TODAY - 1}/recent/fotografie-1.jpg`);

  await preparePetitionPhotos([photo('p1')]);

  expect([...mockFiles].sort()).toEqual([
    `${root}/${TODAY - 1}/recent/fotografie-1.jpg`,
    `${root}/${TODAY}/p1/fotografie-1.jpg`,
  ]);
});

describe('whether the photos that are ready are enough', () => {
  it('needs none for a report without photos', () => {
    expect(isEnoughToSend(0, 0)).toBe(true);
  });

  it('is not enough when no photo of several is ready', () => {
    expect(isEnoughToSend(0, 3)).toBe(false);
  });

  it('is enough when all are ready', () => {
    expect(isEnoughToSend(3, 3)).toBe(true);
  });
});
