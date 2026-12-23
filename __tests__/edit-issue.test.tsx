import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import * as ImagePicker from 'expo-image-picker';
import { Alert, type AlertButton } from 'react-native';

import EditIssueScreen from '@/app/issues/[id]/edit';
import { Localization } from '@/constants/localization';
import { MAX_ISSUE_PHOTOS } from '@/constants/validation';
import { ApiError, NetworkError } from '@/services/errors';
import { getIssueById } from '@/services/issues';
import { updateUserIssue } from '@/services/user';
import type { IssueDetailResponse } from '@/types/issues';
import { deleteFromStorage, uploadToStorage } from '@/utils/photo-upload';

const mockBack = jest.fn();
jest.mock('expo-router', () => ({
  useLocalSearchParams: () => ({ id: 'issue-1' }),
  useRouter: () => ({ back: mockBack }),
}));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('@/store/auth-context', () => ({ useAuth: () => ({ user: { id: 'user-1' } }) }));
jest.mock('@/services/issues', () => ({ getIssueById: jest.fn() }));
jest.mock('@/services/user', () => ({ updateUserIssue: jest.fn() }));
jest.mock('@/utils/photo-upload', () => ({
  compressImage: jest.fn(async (uri: string) => uri),
  uploadToStorage: jest.fn(),
  deleteFromStorage: jest.fn(),
}));
jest.mock('expo-image-picker', () => ({
  requestMediaLibraryPermissionsAsync: jest.fn(async () => ({ granted: true })),
  launchImageLibraryAsync: jest.fn(),
}));
jest.mock('expo-file-system/legacy', () => ({ deleteAsync: jest.fn(async () => undefined) }));

const text = Localization.myIssues;
const issue: IssueDetailResponse = {
  id: 'issue-1',
  title: 'Groapă în asfalt',
  description: 'O groapă mare lângă trecere.',
  category: 'Infrastructure',
  address: 'Strada Test 1',
  latitude: 44.43,
  longitude: 26.1,
  district: 'Sector 2',
  urgency: 'High',
  status: 'Rejected',
  emailsSent: 0,
  communityVotes: 3,
  hasVoted: null,
  desiredOutcome: 'Asfaltare',
  communityImpact: null,
  createdAt: '2026-12-01T08:00:00Z',
  updatedAt: '2026-12-02T09:10:11.123456Z',
  photos: [
    { id: 'p1', url: 'https://x/one.jpg', description: null, isPrimary: false, createdAt: '' },
    { id: 'p2', url: 'https://x/main.jpg', description: null, isPrimary: true, createdAt: '' },
  ],
  authorities: [
    { authorityId: 'a1', name: 'Primăria', email: 'p@x.ro', isPredefined: true },
    { authorityId: null, name: 'Vecinul', email: 'v@x.ro', isPredefined: false },
  ],
  user: { id: 'user-1', name: 'Ana', photoUrl: null },
};
const fullRequest = {
  title: 'Groapă în asfalt',
  description: 'O groapă mare lângă trecere.',
  category: 'Infrastructure',
  address: 'Strada Test 1',
  latitude: 44.43,
  longitude: 26.1,
  district: 'Sector 2',
  urgency: 'High',
  desiredOutcome: 'Asfaltare',
  communityImpact: null,
  photoUrls: ['https://x/main.jpg', 'https://x/one.jpg'],
  authorities: [
    { authorityId: 'a1', customName: null, customEmail: null },
    { authorityId: null, customName: 'Vecinul', customEmail: 'v@x.ro' },
  ],
  resubmit: true,
  expectedUpdatedAt: '2026-12-02T09:10:11.123456Z',
};

let client: QueryClient;
const alert = jest.spyOn(Alert, 'alert');
const lastAlertButton = (label: string) =>
  (alert.mock.lastCall?.[2] as AlertButton[]).find((b) => b.text === label);

async function open(current: IssueDetailResponse = issue) {
  jest.mocked(getIssueById).mockResolvedValue(current);
  const view = await render(
    <QueryClientProvider client={client}>
      <EditIssueScreen />
    </QueryClientProvider>,
  );
  await screen.findByDisplayValue(current.title ?? '');
  return view;
}
const typeTitle = (title: string) =>
  fireEvent.changeText(screen.getByLabelText(text.titleLabel), title);
const save = () => fireEvent.press(screen.getByText(text.saveChanges));
async function addPhoto(url: string) {
  jest.mocked(uploadToStorage).mockResolvedValue(url);
  jest.mocked(ImagePicker.launchImageLibraryAsync).mockResolvedValue({
    canceled: false,
    assets: [{ uri: 'file://new.jpg', width: 100, height: 100 }],
  });
  await fireEvent.press(screen.getByText(text.gallery));
  await screen.findByText(text.photoCount(3, MAX_ISSUE_PHOTOS));
}
const removePhoto = (number: number) =>
  fireEvent.press(screen.getByLabelText(`${text.deletePhoto} ${number}`));

beforeEach(() => {
  jest.clearAllMocks();
  alert.mockImplementation(() => undefined);
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { gcTime: Infinity } },
  });
  jest.mocked(updateUserIssue).mockResolvedValue(issue);
});
afterEach(() => client.clear());

it('saves the whole issue, not only the fields on the screen', async () => {
  await open();
  await typeTitle('  Groapă adâncă ');
  await save();

  await waitFor(() => expect(mockBack).toHaveBeenCalled());
  expect(updateUserIssue).toHaveBeenCalledWith('issue-1', { ...fullRequest, title: 'Groapă adâncă' });
});

it('starts from the current version when an older one is cached', async () => {
  client.setQueryData(['issues', 'detail', 'issue-1'], { ...issue, title: 'Vechi', updatedAt: 'old' }, { updatedAt: 1 });
  await open();
  await typeTitle('Titlu nou');
  await save();

  await waitFor(() => expect(updateUserIssue).toHaveBeenCalled());
  expect(jest.mocked(updateUserIssue).mock.lastCall?.[1].expectedUpdatedAt).toBe(issue.updatedAt);
});

it('keeps what the user typed when the issue is fetched again', async () => {
  await open();
  await typeTitle('Titlu nou');
  jest.mocked(getIssueById).mockResolvedValue({ ...issue, title: 'Altul', updatedAt: 'newer' });
  await act(() => client.refetchQueries({ queryKey: ['issues', 'detail', 'issue-1'] }));
  await save();

  await waitFor(() => expect(updateUserIssue).toHaveBeenCalled());
  expect(updateUserIssue).toHaveBeenCalledWith('issue-1', { ...fullRequest, title: 'Titlu nou' });
});

it('offers to reload after a conflict and then saves against the new version', async () => {
  jest.mocked(updateUserIssue).mockRejectedValueOnce(new ApiError(409, 'changed', { code: 'ISSUE_EDIT_CONFLICT' }));
  await open();
  await typeTitle('Titlu nou');
  await save();
  await waitFor(() => expect(alert).toHaveBeenCalled());
  expect(screen.getByText(Localization.errors.codes.ISSUE_EDIT_CONFLICT!)).toBeTruthy();

  jest.mocked(getIssueById).mockResolvedValue({ ...issue, title: 'De la admin', updatedAt: 'newer' });
  lastAlertButton(text.reload)?.onPress?.();
  await screen.findByDisplayValue('De la admin');
  expect(screen.queryByText(Localization.errors.codes.ISSUE_EDIT_CONFLICT!)).toBeNull();
  await typeTitle('Titlu final');
  await save();

  await waitFor(() => expect(updateUserIssue).toHaveBeenCalledTimes(2));
  expect(jest.mocked(updateUserIssue).mock.lastCall?.[1]).toMatchObject({
    title: 'Titlu final',
    expectedUpdatedAt: 'newer',
  });
});

it('asks first when the edit takes a public issue off the site', async () => {
  await open({ ...issue, status: 'Active' });
  await save();
  expect(alert).not.toHaveBeenCalled(); // nothing changed yet

  await typeTitle('Titlu nou');
  await save();
  expect(updateUserIssue).not.toHaveBeenCalled();
  lastAlertButton(text.save)?.onPress?.();
  await waitFor(() => expect(updateUserIssue).toHaveBeenCalled());
});

it('refuses a description the server would refuse', async () => {
  await open();
  await fireEvent.changeText(screen.getByLabelText(text.descriptionLabel), 'scurt');
  await save();
  expect(updateUserIssue).not.toHaveBeenCalled();
  expect(screen.getByText(text.descriptionTooShort(10))).toBeOnTheScreen();
});

describe('photos in storage', () => {
  it('never deletes a photo the issue already had', async () => {
    const view = await open();
    await removePhoto(1);
    await save();
    await waitFor(() => expect(mockBack).toHaveBeenCalled());
    await view.unmount();

    expect(jest.mocked(updateUserIssue).mock.lastCall?.[1].photoUrls).toEqual(['https://x/one.jpg']);
    expect(deleteFromStorage).not.toHaveBeenCalled();
  });

  it('deletes a new photo that is removed before saving', async () => {
    await open();
    await addPhoto('https://x/new.jpg');
    await removePhoto(3);
    expect(jest.mocked(deleteFromStorage).mock.calls.map(([url]) => url)).toEqual(['https://x/new.jpg']);
  });

  it('deletes new photos when the screen is left without saving', async () => {
    const view = await open();
    await addPhoto('https://x/new.jpg');
    await view.unmount();
    expect(jest.mocked(deleteFromStorage).mock.calls.map(([url]) => url)).toEqual(['https://x/new.jpg']);
  });

  it('keeps a new photo after a save whose result is unknown', async () => {
    jest.mocked(updateUserIssue).mockRejectedValueOnce(new NetworkError());
    const view = await open();
    await addPhoto('https://x/new.jpg');
    await save();
    await waitFor(() => expect(alert).toHaveBeenCalledWith(text.saveError, Localization.errors.noConnection));
    await removePhoto(3);
    await view.unmount();
    expect(deleteFromStorage).not.toHaveBeenCalled();
  });
});
