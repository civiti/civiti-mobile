import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import * as ImagePicker from 'expo-image-picker';
import { router, Stack } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import { Alert, Text, type AlertButton } from 'react-native';

import IssueLayout from '@/app/issues/[id]/_layout';
import * as EditLayout from '@/app/issues/[id]/edit/_layout';
import EditAuthoritiesScreen from '@/app/issues/[id]/edit/authorities';
import EditIssueScreen from '@/app/issues/[id]/edit/index';
import EditPlaceScreen from '@/app/issues/[id]/edit/place';
import { Localization } from '@/constants/localization';
import { MAX_ISSUE_PHOTOS } from '@/constants/validation';
import { getAuthorities, getSuggestedAuthorities } from '@/services/authorities';
import { ApiError, NetworkError } from '@/services/errors';
import { enhanceText, getIssueById } from '@/services/issues';
import { getPlaceAt, suggestPlaces } from '@/services/places';
import { updateUserIssue } from '@/services/user';
import type { SuggestedAuthorityResponse } from '@/types/authorities';
import type { EnhanceTextResponse, IssueDetailResponse } from '@/types/issues';
import type { PlaceAtPoint } from '@/types/places';
import { setAiConsent } from '@/utils/ai-consent';
import { deleteFromStorage, uploadToStorage } from '@/utils/photo-upload';

jest.mock('react-native-maps', () => ({
  __esModule: true,
  default: jest.requireActual('react-native').View,
}));
jest.mock('@/services/places', () => ({ getPlaceAt: jest.fn(), suggestPlaces: jest.fn() }));
jest.mock('@/services/authorities', () => ({
  getAuthorities: jest.fn(),
  getSuggestedAuthorities: jest.fn(),
}));
// expo-router's test tools replace reanimated with less than this needs.
jest.mock('@/components/loading-skeleton', () => ({ SkeletonBlock: () => null }));
jest.mock('@/store/auth-context', () => ({ useAuth: () => ({ user: { id: 'user-1' } }) }));
jest.mock('@/services/issues', () => ({ getIssueById: jest.fn(), enhanceText: jest.fn() }));
jest.mock('@/services/user', () => ({ updateUserIssue: jest.fn() }));
jest.mock('@/utils/photo-upload', () => ({
  compressImage: jest.fn(async (uri: string) => uri),
  uploadToStorage: jest.fn(),
  deleteFromStorage: jest.fn(),
  deleteTemporaryFile: jest.fn(),
}));
jest.mock('expo-image-picker', () => ({
  requestMediaLibraryPermissionsAsync: jest.fn(async () => ({ granted: true })),
  launchImageLibraryAsync: jest.fn(),
}));

const text = Localization.myIssues;
const report = Localization.newIssue;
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

const placeAt: PlaceAtPoint = {
  inServiceArea: true,
  district: 'Sector 2',
  address: 'Strada Test 1',
  street: 'Strada Test',
  houseNumber: '1',
  distanceMeters: 3,
  nearDistrictBorder: false,
  nearbyDistricts: [],
  attribution: '© OpenStreetMap contributors (ODbL)',
};
const listed = (id: string, name: string, email: string) => ({
  id,
  name,
  email,
  city: 'București',
  district: 'Sector 2',
});

const suggested = { ...listed('a5', 'Primăria S5', 's5@x.ro'), preselected: true };

let client: QueryClient;
const alert = jest.spyOn(Alert, 'alert');
const lastAlertButton = (label: string) =>
  (alert.mock.lastCall?.[2] as AlertButton[]).find((b) => b.text === label);

const Root = () => (
  <QueryClientProvider client={client}>
    <Stack screenOptions={{ headerShown: false }} />
  </QueryClientProvider>
);
const app = {
  _layout: Root,
  index: () => <Text>my issues</Text>,
  'issues/[id]/_layout': IssueLayout,
  'issues/[id]/index': () => null,
  'issues/[id]/edit/_layout': EditLayout,
  'issues/[id]/edit/index': EditIssueScreen,
  'issues/[id]/edit/place': EditPlaceScreen,
  'issues/[id]/edit/authorities': EditAuthoritiesScreen,
};

/** Opens the edit screen from the list of issues, as the app does. */
async function open(current: IssueDetailResponse = issue) {
  jest.mocked(getIssueById).mockResolvedValue(current);
  await renderRouter(app as never, { initialUrl: '/' });
  await act(() => router.push({ pathname: '/issues/[id]/edit', params: { id: 'issue-1' } }));
  await screen.findByDisplayValue(current.title ?? '');
}
const expectClosed = () => waitFor(() => expect(screen).toHavePathname('/'));
const leave = () => act(() => router.back());
const typeTitle = (title: string) =>
  fireEvent.changeText(screen.getByLabelText(report.titleLabel), title);
const save = () => fireEvent.press(screen.getByText(text.saveChanges));
const saveButton = () => screen.getByRole('button', { name: text.saveChanges });
const sentRequest = () => jest.mocked(updateUserIssue).mock.lastCall?.[1];
const openPlace = async () => {
  await fireEvent.press(screen.getByLabelText(new RegExp(`^${report.placeLabel},`)));
  await screen.findByText(report.placeTitle);
};
const openAuthorities = async () => {
  await fireEvent.press(screen.getByLabelText(new RegExp(`^${report.authoritiesLabel}`)));
  await screen.findByText(report.authoritiesTitle);
};
const settleMap = (latitude: number, longitude: number) =>
  fireEvent(screen.getByTestId('place-map'), 'regionChangeComplete', { latitude, longitude });
async function addPhoto(url: string) {
  jest.mocked(uploadToStorage).mockResolvedValue(url);
  jest.mocked(ImagePicker.launchImageLibraryAsync).mockResolvedValue({
    canceled: false,
    assets: [{ uri: 'file://new.jpg', width: 100, height: 100 }],
  });
  await fireEvent.press(screen.getByText(report.gallery));
  await screen.findByText(report.photoCount(3, MAX_ISSUE_PHOTOS));
}
const removePhoto = (number: number) =>
  fireEvent.press(screen.getByLabelText(report.deletePhoto(number)));

beforeEach(() => {
  jest.clearAllMocks();
  alert.mockImplementation(() => undefined);
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { gcTime: Infinity } },
  });
  jest.mocked(updateUserIssue).mockResolvedValue(issue);
  jest.mocked(getPlaceAt).mockResolvedValue(placeAt);
  jest.mocked(suggestPlaces).mockReturnValue(new Promise(() => undefined));
  jest.mocked(getAuthorities).mockResolvedValue([listed('a1', 'Primăria', 'p@x.ro')]);
  jest.mocked(getSuggestedAuthorities).mockResolvedValue([suggested]);
});
afterEach(() => client.clear());

it('saves the whole issue, not only the fields on the screen', async () => {
  await open();
  await typeTitle('  Groapă adâncă ');
  await save();

  await expectClosed();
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
  await act(async () => jest.advanceTimersByTime(1000));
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
  await screen.findByText(Localization.errors.codes.ISSUE_EDIT_CONFLICT!);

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

it('stays open until the save has ended, so that a failure is not missed', async () => {
  let fail: (error: Error) => void = () => undefined;
  jest.mocked(updateUserIssue).mockReturnValueOnce(new Promise((_, reject) => (fail = reject)));
  await open();
  await typeTitle('Titlu nou');
  await save();
  await leave();
  expect(screen).toHavePathname('/issues/issue-1/edit');

  await act(async () => fail(new ApiError(409, 'changed', { code: 'ISSUE_EDIT_CONFLICT' })));
  await waitFor(() =>
    expect(alert).toHaveBeenCalledWith(text.saveError, text.conflictMessage, expect.anything()),
  );
  await waitFor(() => expect(saveButton()).toBeEnabled());
  await leave();
  await expectClosed();
});

it('does not close a report that was opened from a notification while it saved', async () => {
  let answer: (value: IssueDetailResponse) => void = () => undefined;
  jest.mocked(updateUserIssue).mockReturnValueOnce(
    new Promise((resolve) => {
      answer = resolve;
    }),
  );
  await open();
  await save();
  await act(() => router.push({ pathname: '/issues/[id]', params: { id: 'other' } }));
  await act(async () => answer(issue));
  expect(screen).toHavePathname('/issues/other');
  await leave();
  await expectClosed();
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
  await fireEvent.changeText(screen.getByLabelText(report.descriptionLabel), 'scurt');
  await save();
  expect(updateUserIssue).not.toHaveBeenCalled();
  expect(screen.getByText(report.shortDescription(10))).toBeOnTheScreen();
});

it('can change everything else the report says', async () => {
  await open();
  await fireEvent.press(screen.getByRole('radio', { name: Localization.category.Safety }));
  await fireEvent.press(screen.getByRole('button', { name: report.moreDetails }));
  await fireEvent.press(screen.getByRole('radio', { name: Localization.urgency.Urgent }));
  await fireEvent.changeText(screen.getByDisplayValue('Asfaltare'), '');
  await fireEvent.changeText(
    screen.getByLabelText(new RegExp(`^${report.communityImpactLabel}`)),
    'Elevii',
  );
  await save();

  await expectClosed();
  expect(sentRequest()).toEqual({
    ...fullRequest,
    category: 'Safety',
    urgency: 'Urgent',
    desiredOutcome: null,
    communityImpact: 'Elevii',
  });
});

describe('a text the AI improved', () => {
  const improved: EnhanceTextResponse = {
    enhancedDescription: 'Lângă trecere este o groapă adâncă.',
    enhancedDesiredOutcome: 'Asfaltarea porțiunii.',
    enhancedCommunityImpact: null,
    usedOriginalText: false,
    warning: null,
    isRateLimited: false,
  };
  beforeEach(() => setAiConsent('user-1', true));
  const enhance = () => fireEvent.press(screen.getByRole('button', { name: report.enhance }));

  it('is a change that can be saved', async () => {
    jest.mocked(enhanceText).mockResolvedValue(improved);
    await open({ ...issue, status: 'Active' });
    expect(saveButton()).toBeDisabled();
    await enhance();
    await screen.findByText(report.enhancedWithDetails);
    expect(jest.mocked(enhanceText).mock.lastCall?.[0]).toEqual({
      description: issue.description,
      desiredOutcome: 'Asfaltare',
      communityImpact: null,
      category: 'Infrastructure',
    });
    await save();
    lastAlertButton(text.save)?.onPress?.();

    await expectClosed();
    expect(sentRequest()).toEqual({
      ...fullRequest,
      description: 'Lângă trecere este o groapă adâncă.',
      desiredOutcome: 'Asfaltarea porțiunii.',
    });
  });

  it('comes too late behind the question whether to save', async () => {
    let answer: (value: EnhanceTextResponse) => void = () => undefined;
    jest.mocked(enhanceText).mockReturnValue(new Promise((resolve) => (answer = resolve)));
    await open({ ...issue, status: 'Active' });
    await typeTitle('Titlu nou');
    await enhance();
    await waitFor(() => expect(enhanceText).toHaveBeenCalled());
    await save();
    await act(async () => answer(improved));
    expect(screen.getByDisplayValue(issue.description!)).toBeOnTheScreen();
    lastAlertButton(text.save)?.onPress?.();

    await expectClosed();
    expect(sentRequest()).toEqual({ ...fullRequest, title: 'Titlu nou' });
  });
});

describe('without a change', () => {
  const active: IssueDetailResponse = { ...issue, status: 'Active' };

  it('has nothing to save, also after looking at the place and the authorities', async () => {
    await open(active);
    expect(saveButton()).toBeDisabled();
    await openPlace();
    await settleMap(44.4300001, 26.1);
    await fireEvent.press(screen.getByText(report.confirmPlace));
    await openAuthorities();
    // Off and on again, so it is now the last one.
    await fireEvent.press(await screen.findByRole('checkbox', { name: 'Primăria' }));
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Primăria' }));
    await fireEvent.press(screen.getByText(report.done));
    expect(saveButton()).toBeDisabled();

    await typeTitle('Titlu nou');
    expect(saveButton()).toBeEnabled();
    await typeTitle(issue.title ?? '');
    expect(saveButton()).toBeDisabled();
  });

  it('can still be sent back when it was rejected', async () => {
    await open();
    await save();
    await expectClosed();
    expect(sentRequest()).toEqual(fullRequest);
  });
});

describe('the place', () => {
  it('in another sector brings the authorities of that sector', async () => {
    jest.mocked(getPlaceAt).mockImplementation(async ({ latitude }) =>
      latitude === issue.latitude
        ? placeAt
        : { ...placeAt, district: 'Sector 5', address: 'Strada Alta 9' },
    );
    let answer: (value: SuggestedAuthorityResponse[]) => void = () => undefined;
    jest.mocked(getSuggestedAuthorities).mockImplementation(({ district }) =>
      district === 'Sector 5' ? new Promise((resolve) => (answer = resolve)) : Promise.resolve([]),
    );
    await open();
    await openPlace();
    await screen.findByText(placeAt.attribution);
    await settleMap(44.41, 26.07);
    await screen.findByText('Strada Alta 9');
    await fireEvent.press(screen.getByText(report.confirmPlace));

    await screen.findByText('Strada Alta 9, Sector 5');
    expect(saveButton()).toBeDisabled(); // not without authorities
    await act(async () => answer([suggested]));
    await screen.findByText('Primăria S5');
    await save();
    await expectClosed();
    expect(sentRequest()).toEqual({
      ...fullRequest,
      address: 'Strada Alta 9',
      district: 'Sector 5',
      latitude: 44.41,
      longitude: 26.07,
      authorities: [{ authorityId: 'a5', customName: null, customEmail: null }],
    });
  });

  it('outside București can be kept, but not chosen again', async () => {
    const outside = { ...issue, address: 'Strada Lungă 3, Brașov', district: 'Brașov', latitude: 45.65, longitude: 25.6 };
    jest.mocked(getPlaceAt).mockResolvedValue({ ...placeAt, inServiceArea: false, district: null });
    await open(outside);
    await openPlace();
    await screen.findByText(report.outsideArea);
    expect(screen.getByRole('button', { name: report.confirmPlace })).toBeDisabled();
    await fireEvent.press(screen.getByLabelText(Localization.actions.back));

    await typeTitle('Titlu nou');
    await save();
    await expectClosed();
    expect(sentRequest()).toEqual({
      ...fullRequest,
      title: 'Titlu nou',
      address: 'Strada Lungă 3, Brașov',
      district: 'Brașov',
      latitude: 45.65,
      longitude: 25.6,
    });
  });
});

describe('the authorities', () => {
  it('can be changed', async () => {
    await open();
    await openAuthorities();
    await fireEvent.press(await screen.findByRole('checkbox', { name: 'Vecinul' }));
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Primăria S5' }));
    await fireEvent.press(screen.getByText(report.done));
    await screen.findByText('Primăria, Primăria S5');
    await save();

    await expectClosed();
    expect(sentRequest()?.authorities).toEqual([
      { authorityId: 'a1', customName: null, customEmail: null },
      { authorityId: 'a5', customName: null, customEmail: null },
    ]);
  });

  it('of another category are not saved when the new ones can not be loaded', async () => {
    jest.mocked(getPlaceAt).mockResolvedValue({ ...placeAt, district: 'Sector 5' });
    await open();
    await openPlace();
    await waitFor(() => expect(screen.getByText('Sector 5')).toBeOnTheScreen());
    await fireEvent.press(screen.getByText(report.confirmPlace));
    await screen.findByText('Primăria S5');

    jest.mocked(getSuggestedAuthorities).mockRejectedValue(new NetworkError());
    await fireEvent.press(screen.getByRole('radio', { name: Localization.category.Safety }));
    await screen.findByText(report.authoritiesFailed);
    await save();
    expect(updateUserIssue).not.toHaveBeenCalled();
  });

  it('do not change by themselves when the category does', async () => {
    await open();
    await fireEvent.press(screen.getByRole('radio', { name: Localization.category.Safety }));
    await waitFor(() =>
      expect(getSuggestedAuthorities).toHaveBeenCalledWith(expect.objectContaining({ category: 'Safety' })),
    );
    expect(screen.getByText('Primăria, Vecinul')).toBeOnTheScreen();
  });

  it('are needed, unless the issue never had any', async () => {
    await open();
    await openAuthorities();
    await fireEvent.press(await screen.findByRole('checkbox', { name: 'Vecinul' }));
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Primăria' }));
    await fireEvent.press(screen.getByText(report.done));
    await save();
    expect(screen.getByText(report.missingAuthority)).toBeOnTheScreen();
    expect(updateUserIssue).not.toHaveBeenCalled();
    await screen.unmount();

    client.clear();
    await open({ ...issue, authorities: [] });
    await typeTitle('Titlu nou');
    await save();
    await expectClosed();
    expect(sentRequest()?.authorities).toEqual([]);
  });
});

it('opens the place and the authorities once, however quickly they are tapped', async () => {
  await open();
  for (const [label, name] of [
    [report.placeLabel, 'place'],
    [report.authoritiesLabel, 'authorities'],
  ]) {
    const row = screen.getByLabelText(new RegExp(`^${label}`));
    await fireEvent.press(row);
    await fireEvent.press(row);
    expect(screen).toHavePathname(`/issues/issue-1/edit/${name}`);
    await leave();
    expect(screen).toHavePathname('/issues/issue-1/edit');
  }
});

it('keeps a title that is longer than the limit for new ones', async () => {
  const title = 'a'.repeat(190);
  await open({ ...issue, title });
  expect(screen.getByLabelText(report.titleLabel).props.maxLength).toBe(190);
  await fireEvent.changeText(screen.getByLabelText(report.descriptionLabel), 'O groapă și mai mare.');
  await save();
  await expectClosed();
  expect(sentRequest()).toMatchObject({ title, description: 'O groapă și mai mare.' });
});

it('can be left while the issue is loading or did not load', async () => {
  jest.mocked(getIssueById).mockRejectedValue(new NetworkError());
  await renderRouter(app as never, { initialUrl: '/' });
  await act(() => router.push({ pathname: '/issues/[id]/edit', params: { id: 'issue-1' } }));
  await screen.findByText(Localization.errors.generic);
  await fireEvent.press(screen.getByLabelText(Localization.actions.back));
  await expectClosed();
});

describe('photos in storage', () => {
  it('never deletes a photo the issue already had', async () => {
    await open();
    await removePhoto(1);
    await save();
    await expectClosed();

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
    await open();
    await addPhoto('https://x/new.jpg');
    await leave();
    expect(jest.mocked(deleteFromStorage).mock.calls.map(([url]) => url)).toEqual(['https://x/new.jpg']);
  });

  it('keeps a new photo after a save whose result is unknown', async () => {
    jest.mocked(updateUserIssue).mockRejectedValueOnce(new NetworkError());
    await open();
    await addPhoto('https://x/new.jpg');
    await save();
    await waitFor(() => expect(alert).toHaveBeenCalledWith(text.saveError, Localization.errors.noConnection));
    await removePhoto(3);
    await leave();
    expect(deleteFromStorage).not.toHaveBeenCalled();
  });
});
