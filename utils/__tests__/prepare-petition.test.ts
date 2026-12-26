import type { IssueDetailResponse } from '@/types/issues';

import { canAttachFiles } from '../compose-email';
import { preparePetitionPhotos } from '../petition-photos';
import { PetitionPhotosError, preparePetition } from '../prepare-petition';

jest.mock('../compose-email', () => ({ canAttachFiles: jest.fn() }));
jest.mock('../petition-photos', () => ({
  ...jest.requireActual<typeof import('../petition-photos')>('../petition-photos'),
  preparePetitionPhotos: jest.fn(),
}));
jest.mock('expo-file-system', () => ({}));
jest.mock('../photo-upload', () => ({}));
jest.mock('@/services/auth', () => ({ supabase: {} }));

const authority = { authorityId: 'a1', name: 'Primăria', email: 'p@x.ro', isPredefined: true };
const photo = (id: string, url: string | null = `https://x/${id}.jpg`) => ({
  id,
  url,
  description: null,
  isPrimary: false,
  createdAt: '',
});
const issueWith = (photos: IssueDetailResponse['photos']) =>
  ({ id: 'abc', title: 'Groapă', description: 'O groapă.', address: 'Strada Test 1', photos }) as IssueDetailResponse;

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(canAttachFiles).mockResolvedValue(true);
});

it('attaches the photos and says how many in the text', async () => {
  jest.mocked(preparePetitionPhotos).mockResolvedValue(['file:///1.jpg', 'file:///2.jpg']);
  const photos = [photo('p1'), photo('p2')];

  const { email, attachments, missingPhotos } = await preparePetition({ authority, issue: issueWith(photos) });

  expect(preparePetitionPhotos).toHaveBeenCalledWith(photos);
  expect(attachments).toEqual(['file:///1.jpg', 'file:///2.jpg']);
  expect(missingPhotos).toBe(0);
  expect(email.to).toBe('p@x.ro');
  expect(email.body).toContain('Atașez 2 fotografii care documentează problema.');
});

it('counts in the text only the photos that are really attached, and says how many are missing', async () => {
  jest.mocked(preparePetitionPhotos).mockResolvedValue(['file:///2.jpg']);

  const { email, attachments, missingPhotos } = await preparePetition({
    authority,
    // The photo without an address was never one that could be attached.
    issue: issueWith([photo('p1'), photo('p2'), photo('p3', null)]),
  });

  expect(attachments).toEqual(['file:///2.jpg']);
  expect(missingPhotos).toBe(1);
  expect(email.body).toContain('Atașez o fotografie care documentează problema.');
});

it('opens no petition when no photo could be made ready', async () => {
  jest.mocked(preparePetitionPhotos).mockResolvedValue([]);

  await expect(preparePetition({ authority, issue: issueWith([photo('p1')]) })).rejects.toBeInstanceOf(
    PetitionPhotosError,
  );
});

it('writes a petition without photos where the phone cannot attach files', async () => {
  jest.mocked(canAttachFiles).mockResolvedValue(false);

  const { email, attachments, missingPhotos } = await preparePetition({
    authority,
    issue: issueWith([photo('p1')]),
  });

  expect(preparePetitionPhotos).not.toHaveBeenCalled();
  expect(attachments).toEqual([]);
  // Nothing to tell the person: this phone attaches no photos at all.
  expect(missingPhotos).toBe(0);
  expect(email.body).not.toMatch(/fotografi|https?:/i);
});

it.each([[null], [[]], [[photo('p1', null)]]])('has nothing to fetch for a report with photos %j', async (photos) => {
  const { attachments } = await preparePetition({ authority, issue: issueWith(photos) });

  expect(canAttachFiles).not.toHaveBeenCalled();
  expect(preparePetitionPhotos).not.toHaveBeenCalled();
  expect(attachments).toEqual([]);
});
