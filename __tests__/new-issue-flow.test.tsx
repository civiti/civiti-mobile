import AsyncStorage from '@react-native-async-storage/async-storage';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Stack } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import type { ReactNode } from 'react';
import { Alert, Text, type AlertButton } from 'react-native';

import AuthLayout from '@/app/(auth)/_layout';
import LoginScreen from '@/app/(auth)/login';
import RegisterScreen from '@/app/(auth)/register';
import RegisterProfileScreen from '@/app/(auth)/register-profile';
import TabLayout from '@/app/(tabs)/_layout';
import MyIssuesScreen from '@/app/(tabs)/my-issues';
import NewIssueLayout from '@/app/new-issue/_layout';
import AuthoritiesScreen from '@/app/new-issue/authorities';
import DetailsScreen from '@/app/new-issue/details';
import CameraScreen from '@/app/new-issue/index';
import PlaceScreen from '@/app/new-issue/place';
import SuccessScreen from '@/app/new-issue/success';
import { Localization } from '@/constants/localization';
import { getAuthorities, getSuggestedAuthorities } from '@/services/authorities';
import { autofillFromPhotos } from '@/services/autofill';
import { ApiError, NetworkError } from '@/services/errors';
import { createIssue } from '@/services/issues';
import { getPlaceAt } from '@/services/places';
import { AuthProvider } from '@/store/auth-context';
import type { PlaceAtPoint } from '@/types/places';
import { setAiConsent } from '@/utils/ai-consent';
import { deleteFromStorage } from '@/utils/photo-upload';

// ─── The phone ──────────────────────────────────────────────────

let mockShots = 0;
jest.mock('expo-camera', () => {
  const { useEffect, useImperativeHandle } = jest.requireActual('react');
  const permission = { granted: true };
  return {
    useCameraPermissions: () => [permission, jest.fn(), jest.fn()],
    CameraView: function MockCameraView({ ref, onCameraReady }: any) {
      useImperativeHandle(ref, () => ({
        takePictureAsync: async () => ({ uri: `file://shot-${++mockShots}`, width: 4032 }),
      }));
      // eslint-disable-next-line react-hooks/exhaustive-deps
      useEffect(() => onCameraReady(), []);
      return null;
    },
  };
});
jest.mock('react-native-maps', () => ({
  __esModule: true,
  default: jest.requireActual('react-native').View,
}));
const mockPhone = { latitude: 44.43 };
jest.mock('@/utils/device-position', () => ({
  getDevicePosition: async () => ({ ...mockPhone, longitude: 26.1, accuracy: 8 }),
}));
jest.mock('@/utils/draft-photos', () => ({
  saveDraftPhoto: async ({ uri }: { uri: string }) => {
    const id = uri.replace('file://', '');
    return { id, fileName: `${id}.jpg`, position: null, uploadedUrl: null };
  },
  deleteDraftPhoto: jest.fn(),
  getDraftPhotoUri: (photo: { fileName: string }) => `file://${photo.fileName}`,
  readPhotoForAi: async (photo: { id: string }) => `base64-${photo.id}`,
}));
// expo-router's test tools replace reanimated with less than these need.
jest.mock('@/components/loading-skeleton', () => ({ SkeletonBlock: () => null }));
jest.mock('@/components/ui/segmented-control', () => ({ SegmentedControl: () => null }));
jest.mock('@/components/ui/bottom-sheet', () => ({ ThemedBottomSheet: () => null }));
jest.mock('@gorhom/bottom-sheet', () => ({ BottomSheetScrollView: () => null }));
jest.mock('@/hooks/use-notifications', () => ({
  useNotificationBadge: () => ({ badgeCount: 0, clearBadge: jest.fn() }),
}));

// ─── The server ─────────────────────────────────────────────────

const mockAuth = {
  session: null as object | null,
  tell: (() => undefined) as (event: string, session: object | null) => void,
};
const mockSignIn = async () => {
  mockAuth.tell('SIGNED_IN', { user: { id: 'ana' }, access_token: 'token' });
  return { data: { session: {} }, error: null };
};
jest.mock('@/services/auth', () => ({
  getSession: async () => ({ data: { session: mockAuth.session }, error: null }),
  onAuthStateChange: (listener: typeof mockAuth.tell) => {
    mockAuth.tell = listener;
    return { data: { subscription: { unsubscribe: () => undefined } } };
  },
  signInWithEmail: () => mockSignIn(),
  signUp: () => mockSignIn(),
}));
jest.mock('@/services/user', () => ({
  createUserProfile: jest.fn(async () => undefined),
  getUserIssues: jest.fn(async () => ({ items: [], page: 1, totalPages: 1, totalItems: 0 })),
}));
jest.mock('@/services/autofill', () => ({ autofillFromPhotos: jest.fn() }));
jest.mock('@/services/places', () => ({ getPlaceAt: jest.fn(), suggestPlaces: jest.fn() }));
jest.mock('@/services/issues', () => ({ createIssue: jest.fn() }));
jest.mock('@/services/authorities', () => ({
  getAuthorities: jest.fn(),
  getSuggestedAuthorities: jest.fn(),
}));
jest.mock('@/utils/photo-upload', () => ({
  uploadToStorage: async (uri: string) => uri.replace('file://', 'https://x/'),
  deleteFromStorage: jest.fn(),
}));

const text = Localization.newIssue;
const place: PlaceAtPoint = {
  inServiceArea: true,
  district: 'Sector 1',
  address: 'Bulevardul Dacia 71, București',
  street: 'Bulevardul Dacia',
  houseNumber: '71',
  distanceMeters: 7,
  nearDistrictBorder: false,
  nearbyDistricts: [],
  attribution: '© OpenStreetMap contributors (ODbL)',
};
const elsewhere = { ...place, address: 'Strada Alta 9, București', district: 'Sector 5' };

// ─── The app ────────────────────────────────────────────────────

let client: QueryClient;
let rendered: Awaited<ReturnType<typeof renderRouter>>;
const Root = ({ children }: { children?: ReactNode }) => (
  <QueryClientProvider client={client}>
    <AuthProvider>
      {children}
      <Stack screenOptions={{ headerShown: false }} />
    </AuthProvider>
  </QueryClientProvider>
);
const app = {
  _layout: { unstable_settings: { anchor: '(tabs)' }, default: Root },
  '(tabs)/_layout': TabLayout,
  '(tabs)/index': () => <Text>all issues</Text>,
  '(tabs)/create': () => null,
  '(tabs)/my-issues': MyIssuesScreen,
  '(tabs)/profile': () => null,
  '(auth)/_layout': AuthLayout,
  '(auth)/login': LoginScreen,
  '(auth)/register': RegisterScreen,
  '(auth)/register-profile': RegisterProfileScreen,
  '(auth)/forgot-password': () => null,
  '(auth)/reset-password': () => null,
  'new-issue/_layout': NewIssueLayout,
  'new-issue/index': CameraScreen,
  'new-issue/place': PlaceScreen,
  'new-issue/details': DetailsScreen,
  'new-issue/authorities': AuthoritiesScreen,
  'new-issue/success': SuccessScreen,
};
type State = { routes: { name: string; state?: State }[] } | undefined;
/** The open screens of the flow, from the first to the one in front. */
const getFlow = () => {
  const names = (state: State): string[] =>
    state?.routes.flatMap(({ name, state: inner }) =>
      inner ? names(inner).map((screenName) => `${name}/${screenName}`) : name,
    ) ?? [];
  return names(rendered.getRouterState() as State)
    .filter((name) => !name.includes('(tabs)'))
    .map((name) => name.replace('__root/', ''));
};
const expectScreen = (pathname: string) => waitFor(() => expect(screen).toHavePathname(pathname));

const alert = jest.spyOn(Alert, 'alert');
const answer = (label: string) =>
  act(async () =>
    (alert.mock.lastCall?.[2] as AlertButton[]).find((choice) => choice.text === label)?.onPress?.(),
  );

let taps = 0;
/** Taps a button as soon as it works. */
async function tap(name: string | RegExp) {
  await waitFor(() => expect(screen.getByRole('button', { name })).toBeEnabled());
  taps++;
  await fireEvent.press(screen.getByRole('button', { name }));
}
async function tapCreate() {
  taps++;
  await fireEvent.press(await screen.findByText(Localization.tabs.create));
}
const type = (label: string, value: string) =>
  fireEvent.changeText(screen.getByLabelText(label), value);

async function open(initialUrl: string, isSignedIn: boolean) {
  mockAuth.session = isSignedIn ? { user: { id: 'ana' }, access_token: 'token' } : null;
  rendered = await renderRouter(app as never, { initialUrl });
  await act(async () => undefined); // the session is read
}
async function start({ isSignedIn = true } = {}) {
  await open('/', isSignedIn);
  await tapCreate();
}
const confirmPlace = async () => {
  await expectScreen('/new-issue/place');
  await tap(text.confirmPlace);
  await expectScreen('/new-issue/details');
};
const sentReports = () => jest.mocked(createIssue).mock.calls.map(([report]) => report);

beforeEach(async () => {
  jest.clearAllMocks();
  mockShots = 0;
  mockPhone.latitude = 44.43;
  taps = 0;
  await AsyncStorage.clear();
  await setAiConsent('ana', true);
  alert.mockImplementation(() => undefined);
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { gcTime: Infinity } },
  });
  jest.mocked(getPlaceAt).mockImplementation(async ({ latitude }) => (latitude < 44.42 ? elsewhere : place));
  jest.mocked(getAuthorities).mockResolvedValue([]);
  jest.mocked(getSuggestedAuthorities).mockImplementation(async ({ district }) => [
    { id: district, name: `Primăria ${district}`, email: null, city: 'București', district, preselected: true },
  ]);
  jest.mocked(createIssue).mockResolvedValue({ id: 'new', status: 'Submitted', createdAt: '' });
  jest.mocked(autofillFromPhotos).mockImplementation(async (images) => ({
    isCivicIssue: true,
    problemType: 'pothole',
    category: 'Infrastructure',
    urgency: 'High',
    title: `Groapă în ${images.length} fotografii`,
    description: 'O groapă mare lângă trecere.',
    desiredOutcome: null,
    communityImpact: null,
    confidence: {} as never,
    privacy: { facesVisible: false, licensePlatesVisible: false, photoIndexes: [] },
    usedFallback: false,
    warning: null,
  }));
});
afterEach(() => client.clear());

it('takes a returning user from three photos to a sent report in seven taps', async () => {
  await start();
  await tap(text.takePhoto);
  await tap(text.takePhoto);
  await tap(text.takePhoto);
  await tap(new RegExp(`^${text.done}`));
  await confirmPlace();
  await screen.findByText('Primăria Sector 1');
  await tap(text.send);

  await screen.findByText(text.sentTitle);
  expect(taps).toBe(7);
  expect(alert).not.toHaveBeenCalled();
  expect(autofillFromPhotos).toHaveBeenCalledTimes(1);
  expect(sentReports()).toEqual([
    {
      title: 'Groapă în 3 fotografii',
      description: 'O groapă mare lângă trecere.',
      category: 'Infrastructure',
      urgency: 'High',
      desiredOutcome: null,
      communityImpact: null,
      address: 'Bulevardul Dacia 71, București',
      district: 'Sector 1',
      latitude: 44.43,
      longitude: 26.1,
      authorities: [{ authorityId: 'Sector 1', customName: null, customEmail: null }],
      photoUrls: ['https://x/shot-1.jpg', 'https://x/shot-2.jpg', 'https://x/shot-3.jpg'],
    },
  ]);

  await tap(text.viewMyIssues);
  await expectScreen('/my-issues');
  // Nothing of it is left for the next one.
  await tapCreate();
  await waitFor(() => expect(screen.getByRole('button', { name: text.takePhoto })).toBeEnabled());
  expect(screen.queryByText(text.draftFound)).toBeNull();
});

it('keeps what was chosen while going back and forth', async () => {
  await start();
  await tap(text.takePhoto);
  await tap(new RegExp(`^${text.done}`));
  await confirmPlace();
  await screen.findByDisplayValue('Groapă în 1 fotografii');
  await type(text.titleLabel, 'Titlul meu');

  // The place was wrong.
  await tap(new RegExp(`^${text.placeLabel}`));
  await expectScreen('/new-issue/place');
  await fireEvent(screen.getByTestId('place-map'), 'regionChangeComplete', { latitude: 44.41, longitude: 26.07 });
  await screen.findByText(elsewhere.address);
  await confirmPlace();
  await screen.findByText('Primăria Sector 5');

  // One more photo: the AI looks again, but the place and the title stay.
  await tap(text.changePhotos);
  await expectScreen('/new-issue');
  await tap(text.takePhoto);
  await tap(new RegExp(`^${text.done}`));
  await expectScreen('/new-issue/place');
  await screen.findByText(elsewhere.address);
  await confirmPlace();
  await waitFor(() => expect(autofillFromPhotos).toHaveBeenCalledTimes(2));
  await tap(text.send);

  await screen.findByText(text.sentTitle);
  expect(sentReports()).toMatchObject([
    {
      title: 'Titlul meu',
      address: elsewhere.address,
      authorities: [{ authorityId: 'Sector 5' }],
      photoUrls: ['https://x/shot-1.jpg', 'https://x/shot-2.jpg'],
    },
  ]);
});

it('goes on with a draft from an earlier visit', async () => {
  await start();
  await tap(text.takePhoto);
  await tap(new RegExp(`^${text.done}`));
  await confirmPlace();
  await screen.findByDisplayValue('Groapă în 1 fotografii');
  await type(text.titleLabel, 'Titlul meu');
  await fireEvent.press(screen.getByLabelText(text.changePhotos));
  await tap(Localization.actions.close);
  await answer(text.keepDraft);
  await expectScreen('/');

  taps = 0;
  await tapCreate();
  await screen.findByText(text.draftFound);
  await tap(new RegExp(`^${text.done}`));
  await confirmPlace();
  await screen.findByText('Primăria Sector 1');
  await tap(text.send);
  await screen.findByText(text.sentTitle);
  expect(taps).toBe(4);
  expect(autofillFromPhotos).toHaveBeenCalledTimes(1);
  expect(sentReports()).toMatchObject([{ title: 'Titlul meu', address: place.address }]);
});

it('looks for a new place when all photos were replaced', async () => {
  await start();
  await tap(text.takePhoto);
  await tap(new RegExp(`^${text.done}`));
  await expectScreen('/new-issue/place');
  await fireEvent(screen.getByTestId('place-map'), 'regionChangeComplete', { latitude: 44.41, longitude: 26.07 });
  await screen.findByText(elsewhere.address);
  await confirmPlace();

  await tap(text.changePhotos);
  await expectScreen('/new-issue');
  await tap(text.deletePhoto(1));
  await tap(text.takePhoto);
  await tap(new RegExp(`^${text.done}`));
  await expectScreen('/new-issue/place');
  expect(await screen.findByText(place.address!)).toBeOnTheScreen();
});

it('looks for a new place when a photo from elsewhere replaces the one it came from', async () => {
  await start();
  await tap(text.takePhoto);
  await tap(new RegExp(`^${text.done}`));
  await confirmPlace();
  await screen.findByText('Primăria Sector 1');
  await tap(text.changePhotos);
  await expectScreen('/new-issue');

  // The new one first, and only then the old one goes.
  mockPhone.latitude = 44.41;
  await act(async () => jest.advanceTimersByTimeAsync(60_000));
  await tap(text.takePhoto);
  await screen.findByLabelText(text.deletePhoto(2));
  await act(async () => undefined);
  await tap(text.deletePhoto(1));
  await tap(new RegExp(`^${text.done}`));
  await confirmPlace();
  await screen.findByText('Primăria Sector 5');
  await waitFor(() => expect(autofillFromPhotos).toHaveBeenCalledTimes(2));
  await tap(text.send);

  await screen.findByText(text.sentTitle);
  expect(sentReports()).toMatchObject([
    { address: elsewhere.address, district: 'Sector 5', photoUrls: ['https://x/shot-2.jpg'] },
  ]);
});

describe('two quick taps open a screen once', () => {
  const tapTwice = async (name: string | RegExp) => {
    await waitFor(() => expect(screen.getByRole('button', { name })).toBeEnabled());
    const button = screen.getByRole('button', { name });
    await fireEvent.press(button);
    await fireEvent.press(button);
  };
  const tapCreateTwice = async () => {
    const tab = await screen.findByText(Localization.tabs.create);
    await fireEvent.press(tab);
    await fireEvent.press(tab);
  };

  it('from the tab to the authorities', async () => {
    await open('/', true);
    await tapCreateTwice();
    await expectScreen('/new-issue');
    expect(getFlow()).toEqual(['new-issue/index']);

    await tap(text.takePhoto);
    await tapTwice(new RegExp(`^${text.done}`));
    await expectScreen('/new-issue/place');
    await tapTwice(text.confirmPlace);
    await expectScreen('/new-issue/details');
    await tapTwice(new RegExp(`^${text.authoritiesLabel}`));
    await expectScreen('/new-issue/authorities');
    expect(getFlow()).toEqual(
      ['index', 'place', 'details', 'authorities'].map((name) => `new-issue/${name}`),
    );
  });

  it('from the empty list of the user', async () => {
    await open('/my-issues', true);
    await tapTwice(Localization.myIssues.emptyAction);
    await expectScreen('/new-issue');
    expect(getFlow()).toEqual(['new-issue/index']);
  });

  it('to the sign-in', async () => {
    await open('/', false);
    await tapCreateTwice();
    await expectScreen('/login');
    expect(getFlow()).toHaveLength(1);
  });
});

it('keeps the photos of a report that may have arrived', async () => {
  jest.mocked(createIssue).mockRejectedValueOnce(new NetworkError());
  await start();
  await tap(text.takePhoto);
  await tap(new RegExp(`^${text.done}`));
  await confirmPlace();
  await screen.findByText('Primăria Sector 1');
  await tap(text.send);
  await screen.findByText(text.sendUnsure);

  await tap(text.changePhotos);
  await tap(text.deletePhoto(1));
  expect(deleteFromStorage).not.toHaveBeenCalled();
});

it('has the list of issues behind it when a link opened it', async () => {
  await open('/new-issue', true);
  await tap(text.takePhoto);
  await tap(Localization.actions.close);
  await answer(text.deleteDraft);
  await expectScreen('/');
  expect(screen.getByText('all issues')).toBeOnTheScreen();
});

describe('signing in on the way', () => {
  it('leads to the camera, for someone with an account', async () => {
    await start({ isSignedIn: false });
    await expectScreen('/login');
    await type(Localization.auth.emailLabel, 'ana@example.com');
    await type(Localization.auth.passwordLabel, 'parola123');
    await tap(Localization.auth.submitButton);
    await expectScreen('/new-issue');
    await tap(text.takePhoto);
  });

  it('leads to the camera, for someone who makes an account', async () => {
    await start({ isSignedIn: false });
    await expectScreen('/login');
    await fireEvent.press(screen.getByRole('link', { name: Localization.auth.register }));
    await expectScreen('/register');
    await type(Localization.register.displayNameLabel, 'Ana');
    await type(Localization.auth.emailLabel, 'ana@example.com');
    await type(Localization.auth.passwordLabel, 'parola123');
    await fireEvent.press(
      screen.getAllByLabelText(Localization.register.termsCheckboxLabel)[0],
    );
    await tap(Localization.register.submitButton);
    await expectScreen('/register-profile');
    await tap(Localization.register.skipButton);
    await expectScreen('/new-issue');
    await tap(text.takePhoto);
  });

  it('finds the report again when the session ended before sending', async () => {
    jest.mocked(createIssue).mockRejectedValueOnce(new ApiError(401, ''));
    await start();
    await tap(text.takePhoto);
    await tap(new RegExp(`^${text.done}`));
    await confirmPlace();
    await screen.findByText('Primăria Sector 1');
    await tap(text.send);

    await expectScreen('/login');
    await type(Localization.auth.emailLabel, 'ana@example.com');
    await type(Localization.auth.passwordLabel, 'parola123');
    await tap(Localization.auth.submitButton);
    await screen.findByText(text.draftFound);
    await tap(new RegExp(`^${text.done}`));
    await confirmPlace();
    await tap(text.send);
    await screen.findByText(text.sentTitle);
    expect(sentReports()).toHaveLength(2);
  });
});
