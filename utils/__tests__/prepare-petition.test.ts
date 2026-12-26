import type { IssueDetailResponse } from '@/types/issues';

import type { MailRoute } from '../compose-email';
import { preparePetitionPhotos } from '../petition-photos';
import { getPetitionPhotos, PetitionPhotosError, preparePetition } from '../prepare-petition';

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
const composer: MailRoute = { kind: 'composer' };
const link: MailRoute = { kind: 'link', app: { label: 'Gmail', probe: 'googlegmail://', buildUrl: () => '' } };

beforeEach(() => {
  jest.clearAllMocks();
  // Like the real one, which has nothing to fetch for no photos.
  jest.mocked(preparePetitionPhotos).mockResolvedValue([]);
});

describe('on the way that takes files', () => {
  it('attaches the photos and says how many in the text', async () => {
    jest.mocked(preparePetitionPhotos).mockResolvedValue(['file:///1.jpg', 'file:///2.jpg']);
    const photos = [photo('p1'), photo('p2')];

    const { email, attachments, missingPhotos } = await preparePetition({
      authority,
      issue: issueWith(photos),
      route: composer,
    });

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
      route: composer,
    });

    expect(attachments).toEqual(['file:///2.jpg']);
    expect(missingPhotos).toBe(1);
    expect(email.body).toContain('Atașez o fotografie care documentează problema.');
  });

  it('opens no petition when no photo could be made ready', async () => {
    await expect(
      preparePetition({ authority, issue: issueWith([photo('p1')]), route: composer }),
    ).rejects.toBeInstanceOf(PetitionPhotosError);
  });
});

// The person attaches the photos by hand there, or not: the text cannot promise them.
it('fetches nothing and names no photos on the way of a link', async () => {
  const { email, attachments, missingPhotos } = await preparePetition({
    authority,
    issue: issueWith([photo('p1')]),
    route: link,
  });

  expect(preparePetitionPhotos).toHaveBeenCalledWith([]);
  expect(attachments).toEqual([]);
  expect(missingPhotos).toBe(0);
  expect(email.body).not.toMatch(/fotografi|https?:/i);
});

it.each([[null], [[]], [[photo('p1', null)]]])('has nothing to fetch for a report with photos %j', async (photos) => {
  const issue = issueWith(photos);
  expect(getPetitionPhotos(issue)).toEqual([]);

  const { attachments, missingPhotos } = await preparePetition({ authority, issue, route: composer });
  expect(attachments).toEqual([]);
  expect(missingPhotos).toBe(0);
});
