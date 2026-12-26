import { Directory, File, Paths } from 'expo-file-system';

import type { IssuePhotoResponse } from '@/types/issues';

import { deleteTemporaryFile, saveSmallerJpeg } from './photo-upload';

/**
 * Photos from the website can be 10 MB each and in other formats. An email that is too
 * large for the authority's server comes back, so every photo is attached as a JPEG of
 * a few hundred kilobytes.
 */
const MAX_SIDE = 1600;
const QUALITY = 0.8;
/** For one photo. A download that stalls never fails by itself. */
const DOWNLOAD_TIMEOUT_MS = 30_000;
const DAY_MS = 24 * 60 * 60 * 1000;

const getRoot = () => new Directory(Paths.cache, 'petition-photos');

/** Downloads that are under way, by address of the file they make. */
const pending = new Map<string, Promise<string>>();

/**
 * Whether the petition may be opened when only `ready` of its `wanted` photos could be
 * prepared. When not, the person is asked to try again.
 */
export function isEnoughToSend(ready: number, wanted: number): boolean {
  // TODO(human): choose the rule. Today one photo is enough, and none is not.
  return wanted === 0 || ready > 0;
}

/**
 * Removes the photos of earlier days. The ones of today and yesterday stay, because on
 * Android a mail app may read a file only when the draft is sent.
 */
function removeOldPhotos(today: number): void {
  try {
    const root = getRoot();
    if (!root.exists) return;
    for (const entry of root.list()) {
      const day = Number(entry.name);
      if (!(day >= today - 1)) entry.delete();
    }
  } catch (err) {
    console.warn('[petition-photos] Removing old photos failed:', err);
  }
}

/** `.png` for an address that ends in `.png`, so that the photo is read as what it is. */
function getExtension(url: string): string {
  return /\.[a-z0-9]{2,5}$/i.exec(url.split(/[?#]/)[0])?.[0] ?? '.jpg';
}

async function download(url: string, destination: File): Promise<void> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), DOWNLOAD_TIMEOUT_MS);
  try {
    await File.downloadFileAsync(url, destination, { idempotent: true, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function preparePhoto(url: string, folder: Directory, attachment: File): Promise<string> {
  if (attachment.exists) return attachment.uri;
  if (!folder.exists) folder.create({ intermediates: true });

  const original = new File(folder, `original${getExtension(url)}`);
  try {
    await download(url, original);
    const { uri: copy } = await saveSmallerJpeg(original.uri, { maxSide: MAX_SIDE, quality: QUALITY });
    try {
      await new File(copy).move(attachment);
    } catch (err) {
      deleteTemporaryFile(copy);
      throw err;
    }
    return attachment.uri;
  } finally {
    if (original.exists) original.delete();
  }
}

/**
 * Keeps a small JPEG copy of each photo on the phone, to attach to the petition. The file
 * name is the one the authority sees, and a mail app reads the type from its ending.
 *
 * Resolves to the files that are ready, in the order of the photos. A photo that could
 * not be prepared is left out; see `isEnoughToSend`.
 */
export async function preparePetitionPhotos(photos: readonly IssuePhotoResponse[]): Promise<string[]> {
  const today = Math.floor(Date.now() / DAY_MS);
  removeOldPhotos(today);

  const results = await Promise.all(
    photos.map(async ({ id, url }, index) => {
      if (!url) return null;
      const folder = new Directory(getRoot(), String(today), encodeURIComponent(id));
      const attachment = new File(folder, `fotografie-${index + 1}.jpg`);

      let task = pending.get(attachment.uri);
      if (!task) {
        task = preparePhoto(url, folder, attachment).finally(() => pending.delete(attachment.uri));
        pending.set(attachment.uri, task);
      }
      try {
        return await task;
      } catch (err) {
        console.warn('[petition-photos] Photo', id, 'could not be prepared:', err);
        return null;
      }
    }),
  );
  return results.filter((uri) => uri !== null);
}
