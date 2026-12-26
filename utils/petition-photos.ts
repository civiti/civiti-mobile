import { Directory, File, Paths } from 'expo-file-system';

import { Localization } from '@/constants/localization';
import type { IssuePhotoResponse } from '@/types/issues';

import { deleteTemporaryFile, saveSmallerJpeg } from './photo-upload';

/**
 * The app and the website store photos of about 1 MB, and a report made in another way can
 * hold any size and format. An email that is too large for the authority's server comes
 * back, so every photo is attached as a JPEG of a few hundred kilobytes.
 */
const MAX_SIDE = 1600;
const QUALITY = 0.8;
/** A download that brings nothing for this long is given up. */
const STALL_LIMIT_MS = 20_000;
/** And so is one that takes this long, however it goes: about 1 MB at 100 kbit/s. */
const DOWNLOAD_LIMIT_MS = 90_000;
/** On a slow connection one photo that arrives is worth more than eight that are halfway. */
const PHOTOS_AT_ONCE = 2;
const DAY_MS = 24 * 60 * 60 * 1000;

const getRoot = () => new Directory(Paths.cache, 'petition-photos');

/** Downloads that are under way, by address of the file they make. */
const pending = new Map<string, Promise<string>>();

/**
 * Whether the petition may be opened when only `ready` of its `wanted` photos could be
 * prepared. When not, the person is asked to try again; photos that are ready are kept.
 * When some are missing and this says yes, the person is asked before the email opens.
 */
export function isEnoughToSend(ready: number, wanted: number): boolean {
  // One photo is enough, and none is not: a petition with some of its proof is still worth
  // sending, and one without any is what the authority sets aside. A report without photos
  // needs none.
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
  const giveUp = () => controller.abort();
  const limit = setTimeout(giveUp, DOWNLOAD_LIMIT_MS);
  let stall = setTimeout(giveUp, STALL_LIMIT_MS);
  try {
    await File.downloadFileAsync(url, destination, {
      idempotent: true,
      signal: controller.signal,
      onProgress: () => {
        clearTimeout(stall);
        stall = setTimeout(giveUp, STALL_LIMIT_MS);
      },
    });
  } finally {
    clearTimeout(limit);
    clearTimeout(stall);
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

/** Runs `work` for every item, a few at a time, and keeps the order of the items. */
async function mapAFewAtOnce<Item, Result>(
  items: readonly Item[],
  work: (item: Item, index: number) => Promise<Result>,
): Promise<Result[]> {
  const results = new Array<Result>(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await work(items[index], index);
    }
  };
  await Promise.all(Array.from({ length: Math.min(PHOTOS_AT_ONCE, items.length) }, worker));
  return results;
}

/**
 * Keeps a small JPEG copy of each photo on the phone, without metadata, to attach to the
 * petition or to save to the gallery.
 *
 * Resolves to one entry for each photo, in their order: the file, or null for a photo that
 * could not be prepared. `isWanted` leaves photos out without changing the place, and so the
 * file name, of the others; their entry is null too.
 */
export async function preparePetitionPhotoFiles(
  photos: readonly IssuePhotoResponse[],
  isWanted: (photo: IssuePhotoResponse) => boolean = () => true,
): Promise<(string | null)[]> {
  if (photos.length === 0) return [];
  const today = Math.floor(Date.now() / DAY_MS);
  removeOldPhotos(today);

  return mapAFewAtOnce(photos, async (photo, index) => {
    const { id, url } = photo;
    if (!url || !isWanted(photo)) return null;
    const folder = new Directory(getRoot(), String(today), encodeURIComponent(id));
    const attachment = new File(folder, Localization.email.petition.photoFileName(index + 1));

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
  });
}

/**
 * The files of the photos that are ready, in the order of the photos. A photo that could
 * not be prepared is left out; see `isEnoughToSend`. Its number stays free, because the
 * name of a file is also how the next petition finds it.
 */
export async function preparePetitionPhotos(photos: readonly IssuePhotoResponse[]): Promise<string[]> {
  const files = await preparePetitionPhotoFiles(photos);
  return files.filter((uri) => uri !== null);
}
