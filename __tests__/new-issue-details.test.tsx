import AsyncStorage from '@react-native-async-storage/async-storage';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { router, Stack } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import { useEffect } from 'react';
import {
  AccessibilityInfo,
  Alert,
  type AlertButton,
  Keyboard,
  Platform,
  ScrollView,
  Text,
  TextInput,
} from 'react-native';

import NewIssueLayout from '@/app/new-issue/_layout';
import AuthoritiesScreen from '@/app/new-issue/authorities';
import DetailsScreen from '@/app/new-issue/details';
import { Localization } from '@/constants/localization';
import { AI_CONSENT_KEY } from '@/constants/storage-keys';
import { getSuggestedAuthorities } from '@/services/authorities';
import { autofillFromPhotos } from '@/services/autofill';
import { ApiError, AuthError, NetworkError } from '@/services/errors';
import { createIssue, enhanceText } from '@/services/issues';
import {
  EMPTY_DRAFT,
  parseDraft,
  serializeDraft,
  type DraftAutofill,
  type IssueDraft,
} from '@/store/issue-draft';
import { useIssueDraft } from '@/store/issue-draft-context';
import type { SuggestedAuthorityResponse } from '@/types/authorities';
import type { AutofillResponse } from '@/types/autofill';
import type { EnhanceTextResponse } from '@/types/issues';
import { setAiConsent } from '@/utils/ai-consent';
import { uploadToStorage } from '@/utils/photo-upload';

jest.mock('@/store/auth-context', () => ({
  useAuth: () => ({ user: { id: 'ana' }, loading: false }),
}));
jest.mock('@/services/issues', () => ({ createIssue: jest.fn(), enhanceText: jest.fn() }));
jest.mock('@/services/autofill', () => ({ autofillFromPhotos: jest.fn() }));
jest.mock('@/services/authorities', () => ({
  getAuthorities: jest.fn(async () => []),
  getSuggestedAuthorities: jest.fn(),
}));
jest.mock('@/utils/photo-upload', () => ({
  uploadToStorage: jest.fn(),
  deleteFromStorage: jest.fn(),
}));
jest.mock('@/utils/draft-photos', () => ({
  deleteDraftPhoto: jest.fn(),
  getDraftPhotoUri: (photo: { fileName: string }) => `file://${photo.fileName}`,
  readPhotoForAi: async (photo: { id: string }) => `base64-${photo.id}`,
}));
// expo-router's test tools replace reanimated with less than this needs.
jest.mock('@/components/loading-skeleton', () => ({ SkeletonBlock: () => null }));

const text = Localization.newIssue;
const KEY = '@civiti/issue_draft/ana';
const alert = jest.spyOn(Alert, 'alert');
const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');

const photo = (id: string, uploadedUrl: string | null = `https://x/${id}.jpg`) => ({
  id,
  fileName: `${id}.jpg`,
  position: null,
  uploadedUrl,
});
const place = {
  latitude: 44.38,
  longitude: 26.1,
  address: 'Strada Reșița 14, București',
  district: 'Sector 4',
};
const readBefore: DraftAutofill = {
  photoIds: ['a'],
  textPhotoIds: ['a'],
  status: 'done',
  isCivicIssue: true,
  problemType: 'pothole',
  category: 'Infrastructure',
  filledFields: ['category', 'title', 'description'],
  unsureFields: [],
  facesVisible: false,
  licensePlatesVisible: false,
  privatePhotoIds: [],
  warning: null,
};
/** Nothing left to do but press send. */
const finished: IssueDraft = {
  ...EMPTY_DRAFT,
  photos: [photo('a')],
  place,
  fields: {
    ...EMPTY_DRAFT.fields,
    category: 'Infrastructure',
    title: 'Groapă în carosabil',
    description: 'O groapă mare lângă trecere.',
  },
  autofill: readBefore,
};
const response: AutofillResponse = {
  isCivicIssue: true,
  problemType: 'illegalParking',
  category: 'Transportation',
  urgency: 'High',
  title: 'Mașini pe trotuar',
  description: 'Trotuarul este blocat de mașini.',
  desiredOutcome: null,
  communityImpact: null,
  confidence: {
    problemType: 'high',
    category: 'high',
    urgency: 'high',
    title: 'low',
    description: 'high',
    desiredOutcome: 'low',
    communityImpact: 'low',
  },
  privacy: { facesVisible: false, licensePlatesVisible: false, photoIndexes: [] },
  usedFallback: false,
  warning: null,
};
const authority = (name: string, preselected = true): SuggestedAuthorityResponse => ({
  id: `id-${name}`,
  name,
  email: `${name.toLowerCase().replace(/\s/g, '.')}@x.ro`,
  city: 'București',
  district: 'Sector 4',
  preselected,
});

const later = <T,>() => {
  let resolve: (value: T) => void = () => undefined;
  let reject: (error: Error) => void = () => undefined;
  const promise = new Promise<T>((onResolve, onReject) => {
    resolve = onResolve;
    reject = onReject;
  });
  return { promise, resolve, reject };
};

// ─── The app around the screen ──────────────────────────────────

const scrollTo = jest.mocked(ScrollView.prototype.scrollTo);
let client: QueryClient;
let rendered: Awaited<ReturnType<typeof renderRouter>>;
const openedCamera = jest.fn();
const onEmptyDraft = jest.fn();

/** Stands in for the other screens, which also react to a draft without photos. */
function Other({ name }: { name: string }) {
  const { draft, isLoading } = useIssueDraft();
  const isEmpty = !isLoading && draft.photos.length === 0;
  useEffect(() => {
    if (isEmpty) onEmptyDraft(name);
  }, [isEmpty, name]);
  return <Text>{name}</Text>;
}
function Camera() {
  useEffect(() => openedCamera(), []);
  return <Other name="camera" />;
}
const Root = () => (
  <QueryClientProvider client={client}>
    <Stack screenOptions={{ headerShown: false }} />
  </QueryClientProvider>
);
const app = {
  _layout: Root,
  index: () => <Text>home</Text>,
  'my-issues': () => <Text>mine</Text>,
  'issues/[id]': () => <Text>another report</Text>,
  login: () => <Text>login</Text>,
  'new-issue/_layout': NewIssueLayout,
  'new-issue/index': Camera,
  'new-issue/place': () => <Other name="place" />,
  'new-issue/details': DetailsScreen,
  'new-issue/authorities': AuthoritiesScreen,
  'new-issue/success': () => <Text>success</Text>,
};

type State = { routes: { name: string; state?: State }[] } | undefined;
const getScreens = () => {
  const names = (state: State): string[] =>
    state?.routes.flatMap((route) => (route.state ? names(route.state) : route.name)) ?? [];
  return names(rendered.getRouterState() as State);
};

async function open(draft: IssueDraft) {
  await AsyncStorage.setItem(KEY, serializeDraft(draft));
  rendered = await renderRouter(app, { initialUrl: '/' });
  await act(() => router.push('/new-issue'));
  await act(() => router.push('/new-issue/place'));
  await act(() => router.push('/new-issue/details'));
}
const send = () => fireEvent.press(screen.getByRole('button', { name: text.send }));
const type = (label: string, value: string) =>
  fireEvent.changeText(screen.getByLabelText(label), value);
/** Tells the closest view around a text where it is, or how it was scrolled. */
function tell(event: 'layout' | 'scroll' | 'contentSizeChange', label: string, nativeEvent = {}) {
  const name = `on${event[0].toUpperCase()}${event.slice(1)}`;
  let view = screen.getByText(label);
  while (!view.props[name] && view.parent) view = view.parent;
  return fireEvent(view, event, { nativeEvent });
}
const layOut = (label: string, layout: { y?: number; height?: number }) =>
  tell('layout', label, { layout });
const getAuthorities = () => screen.getByLabelText(new RegExp(`^${text.authoritiesLabel}`));

beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
  await setAiConsent('ana', true);
  alert.mockImplementation(() => undefined);
  announce.mockImplementation(() => undefined);
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  jest.mocked(createIssue).mockResolvedValue({ id: 'new', status: 'Submitted', createdAt: '' });
  jest.mocked(uploadToStorage).mockImplementation(async (uri) => uri.replace('file://', 'https://x/'));
  jest.mocked(autofillFromPhotos).mockResolvedValue(response);
  jest.mocked(getSuggestedAuthorities).mockResolvedValue([
    authority('Primăria S4'),
    authority('Străzi', false),
  ]);
  client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { gcTime: Infinity } },
  });
});
afterEach(() => client.clear());

// ─── Tests ──────────────────────────────────────────────────────

describe('sending', () => {
  it('says what becomes public before anything is sent', async () => {
    await open(finished);
    expect(await screen.findByText(text.publicNote)).toBeTruthy();
    expect(screen.getByText(text.send)).toBeTruthy();
  });

  it('sends what the AI filled in with a single tap', async () => {
    await open({ ...EMPTY_DRAFT, photos: [photo('a', null)], place });
    await screen.findByDisplayValue('Mașini pe trotuar');
    await screen.findByText('Primăria S4');
    await screen.findByText(text.send);
    await send();

    await waitFor(() => expect(getScreens()).toContain('success'));
    expect(createIssue).toHaveBeenCalledTimes(1);
    expect(jest.mocked(createIssue).mock.calls[0][0]).toEqual({
      title: 'Mașini pe trotuar',
      description: 'Trotuarul este blocat de mașini.',
      category: 'Transportation',
      urgency: 'High',
      desiredOutcome: null,
      communityImpact: null,
      ...place,
      authorities: [{ authorityId: 'id-Primăria S4', customName: null, customEmail: null }],
      photoUrls: ['https://x/a.jpg'],
    });
  });

  it('leaves nothing of a sent report behind, and shows no empty screen on the way', async () => {
    await open(finished);
    await screen.findByText('Primăria S4');
    await send();

    await waitFor(() => expect(getScreens()).toEqual(['index', 'success']));
    expect(onEmptyDraft).not.toHaveBeenCalled();
    await act(async () => jest.advanceTimersByTime(1000));
    expect(await AsyncStorage.getItem(KEY)).toBeNull();
  });

  it('sends once, however often it is tapped, and stays open until the answer', async () => {
    const answer = later<never>();
    jest.mocked(createIssue).mockReturnValue(answer.promise);
    await open(finished);
    await screen.findByText('Primăria S4');
    await send();
    await send();
    await act(() => router.back());
    expect(getScreens()).toContain('details');

    // The draft can still change by itself in the meantime.
    jest.mocked(getSuggestedAuthorities).mockResolvedValue([authority('Poliția')]);
    await act(() => client.refetchQueries({ queryKey: ['authorities', 'suggested'] }));
    await screen.findByText('Poliția');
    expect(createIssue).toHaveBeenCalledTimes(1);

    await act(async () => answer.resolve(undefined as never));
    await waitFor(() => expect(getScreens()).toContain('success'));
    expect(createIssue).toHaveBeenCalledTimes(1);
  });

  it('waits for the photos and then sends by itself', async () => {
    const upload = later<string>();
    jest.mocked(uploadToStorage).mockReturnValue(upload.promise);
    await open({ ...finished, photos: [photo('a', null)] });
    await screen.findByText('Primăria S4');
    await send();
    expect(screen.getByText(text.sendAfterUpload)).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: text.uploadingPhotos })).toBeDisabled();
    expect(createIssue).not.toHaveBeenCalled();

    await act(async () => upload.resolve('https://x/late.jpg'));
    await waitFor(() => expect(getScreens()).toContain('success'));
    expect(jest.mocked(createIssue).mock.calls.map(([sent]) => sent.photoUrls)).toEqual([
      ['https://x/late.jpg'],
    ]);
  });

  it('does not send by itself once the user changes something', async () => {
    const upload = later<string>();
    jest.mocked(uploadToStorage).mockReturnValue(upload.promise);
    await open({ ...finished, photos: [photo('a', null)] });
    await screen.findByText('Primăria S4');
    await send();
    await type(text.titleLabel, 'Groapă și');
    await act(async () => upload.resolve('https://x/late.jpg'));

    await screen.findByRole('button', { name: text.send });
    expect(createIssue).not.toHaveBeenCalled();
  });

  it('does not send while the user is choosing authorities', async () => {
    const upload = later<string>();
    jest.mocked(uploadToStorage).mockReturnValue(upload.promise);
    await open({ ...finished, photos: [photo('a', null)] });
    await screen.findByText('Primăria S4');
    await send();
    await fireEvent.press(getAuthorities());
    await act(async () => upload.resolve('https://x/late.jpg'));
    await act(async () => jest.advanceTimersByTime(1000));

    expect(getScreens()).toContain('authorities');
    expect(createIssue).not.toHaveBeenCalled();
  });

  it('adds nothing from the AI after the user pressed send', async () => {
    const upload = later<string>();
    const answer = later<AutofillResponse>();
    jest.mocked(uploadToStorage).mockReturnValue(upload.promise);
    jest.mocked(autofillFromPhotos).mockReturnValue(answer.promise);
    await open({ ...finished, photos: [photo('a', null)], autofill: null });
    await screen.findByText('Primăria S4');
    await screen.findByText(text.autofilling);
    await send();
    await act(async () => answer.resolve(response));
    await act(async () => upload.resolve('https://x/late.jpg'));

    await waitFor(() => expect(createIssue).toHaveBeenCalledTimes(1));
    expect(jest.mocked(createIssue).mock.calls[0][0].title).toBe('Groapă în carosabil');
  });

  it('does not send while the AI reads the photos again, nor what it just wrote', async () => {
    const upload = later<string>();
    const answer = later<AutofillResponse>();
    jest.mocked(uploadToStorage).mockReturnValue(upload.promise);
    jest.mocked(autofillFromPhotos).mockReturnValue(answer.promise);
    await open({
      ...finished,
      photos: [photo('a', null)],
      autofill: { ...readBefore, status: 'stopped' },
    });
    await screen.findByText('Primăria S4');
    await send();
    await fireEvent.press(screen.getByRole('button', { name: text.autofill }));
    await screen.findByText(text.autofilling);
    await act(async () => upload.resolve('https://x/late.jpg'));
    expect(createIssue).not.toHaveBeenCalled();

    await act(async () => answer.resolve(response));
    await screen.findByDisplayValue('Mașini pe trotuar');
    await act(async () => jest.advanceTimersByTime(1000));
    expect(createIssue).not.toHaveBeenCalled();
  });

  it('does not send behind the question about consent', async () => {
    await setAiConsent('ana', false);
    const upload = later<string>();
    jest.mocked(uploadToStorage).mockReturnValue(upload.promise);
    await open({ ...finished, photos: [photo('a', null)], autofill: null });
    await screen.findByText('Primăria S4');
    await send();
    const button = screen.getByRole('button', { name: text.autofill });
    await act(async () => void fireEvent.press(button));
    await waitFor(() => expect(alert).toHaveBeenCalled());
    await act(async () => upload.resolve('https://x/late.jpg'));
    await act(async () => jest.advanceTimersByTime(1000));
    expect(createIssue).not.toHaveBeenCalled();
  });

  it('gives the button back when a photo does not upload after all', async () => {
    const upload = later<string>();
    jest.mocked(uploadToStorage).mockReturnValue(upload.promise);
    await open({ ...finished, photos: [photo('a', null)] });
    await screen.findByText('Primăria S4');
    await send();
    await act(async () => upload.reject(new Error('timeout')));

    await screen.findByText(text.uploadFailed);
    expect(screen.getByRole('button', { name: text.send })).toBeEnabled();
    expect(screen.queryByText(text.sendAfterUpload)).toBeNull();
    expect(createIssue).not.toHaveBeenCalled();
  });

  it('says when a photo did not upload, and tries again', async () => {
    jest.mocked(uploadToStorage).mockRejectedValueOnce(new Error('offline'));
    await open({ ...finished, photos: [photo('a', null)] });
    await screen.findByText(text.uploadFailed);
    expect(screen.getByLabelText(text.retryPhoto(1))).toBeOnTheScreen();

    await fireEvent.press(screen.getByRole('button', { name: Localization.actions.retry }));
    await waitFor(() => expect(screen.queryByText(text.uploadFailed)).toBeNull());
    expect(uploadToStorage).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['a dropped connection', new NetworkError(), text.sendUnsure],
    // A proxy can answer like this although the server took the report.
    ['a broken server', new ApiError(502, 'boom'), text.sendUnsure],
    ['a refusal without a known reason', new ApiError(418, 'no'), text.sendFailed],
    ['a known error', new ApiError(429, 'slow'), Localization.errors.tooManyRequests],
  ])('keeps the report after %s and explains it', async (_, error, message) => {
    jest.mocked(createIssue).mockRejectedValueOnce(error);
    await open(finished);
    await screen.findByText('Primăria S4');
    await send();

    await screen.findByText(message);
    expect(screen.getByDisplayValue('Groapă în carosabil')).toBeOnTheScreen();
    expect(createIssue).toHaveBeenCalledTimes(1);

    await send();
    await waitFor(() => expect(getScreens()).toContain('success'));
  });

  it('leads to the list of reports when it may have arrived', async () => {
    jest.mocked(createIssue).mockRejectedValueOnce(new NetworkError());
    await open(finished);
    await screen.findByText('Primăria S4');
    await send();
    await fireEvent.press(await screen.findByText(text.viewMyIssues));

    expect(getScreens()).toContain('my-issues');
    expect(parseDraft(await AsyncStorage.getItem(KEY))?.fields.title).toBe('Groapă în carosabil');
  });

  it('still says that a report may have arrived after the app was closed', async () => {
    const answer = later<never>();
    jest.mocked(createIssue).mockReturnValue(answer.promise);
    await open(finished);
    await screen.findByText('Primăria S4');
    await send();
    // Already saved: the system may close the app at any moment.
    const saved = parseDraft(await AsyncStorage.getItem(KEY));
    expect(saved?.photos[0].isSent).toBe(true);
    await act(async () => answer.reject(new NetworkError()));
    await rendered.unmount();

    await open(saved!);
    expect(await screen.findByText(text.sendUnsure)).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: text.viewMyIssues })).toBeOnTheScreen();
  });

  it('goes out only once the phone knows that it may have arrived', async () => {
    await open(finished);
    await screen.findByText('Primăria S4');
    const saving = later<void>();
    jest.mocked(AsyncStorage.setItem).mockReturnValueOnce(saving.promise);
    await send();
    await act(async () => jest.advanceTimersByTime(1000));
    expect(createIssue).not.toHaveBeenCalled();
    // Nothing can change or close it anymore.
    await act(() => router.back());
    expect(getScreens()).toContain('details');

    await act(async () => saving.resolve());
    await waitFor(() => expect(getScreens()).toContain('success'));
    expect(createIssue).toHaveBeenCalledTimes(1);
  });

  it('goes out also when the phone has no space left to save anything', async () => {
    await open(finished);
    await screen.findByText('Primăria S4');
    jest.mocked(AsyncStorage.setItem).mockRejectedValueOnce(new Error('disk full'));
    await send();
    await waitFor(() => expect(getScreens()).toContain('success'));
    expect(createIssue).toHaveBeenCalledTimes(1);
  });

  describe('while the user looks at a report from a notification', () => {
    const openAnother = () =>
      act(() => router.push({ pathname: '/issues/[id]', params: { id: 'other' } }));

    it('goes out once, and shows that only when the user is back', async () => {
      const upload = later<string>();
      jest.mocked(uploadToStorage).mockReturnValue(upload.promise);
      await open({ ...finished, photos: [photo('a', null)] });
      await screen.findByText('Primăria S4');
      await send();
      await openAnother();
      await act(async () => upload.resolve('https://x/late.jpg'));
      await waitFor(() => expect(createIssue).toHaveBeenCalledTimes(1));
      await act(async () => jest.advanceTimersByTime(1000));
      expect(screen).toHavePathname('/issues/other');

      // The draft can still change by itself in the meantime.
      jest.mocked(getSuggestedAuthorities).mockResolvedValue([authority('Poliția')]);
      await act(() => client.refetchQueries({ queryKey: ['authorities', 'suggested'] }));
      await act(async () => jest.advanceTimersByTime(1000));
      expect(createIssue).toHaveBeenCalledTimes(1);
      // The app may be closed here. A report that arrived must not come back as a draft.
      expect(await AsyncStorage.getItem(KEY)).toBeNull();
      expect(onEmptyDraft).not.toHaveBeenCalled();

      await act(() => router.back());
      await waitFor(() => expect(getScreens()).toContain('success'));
      expect(getScreens()).not.toContain('details');
      expect(createIssue).toHaveBeenCalledTimes(1);
      expect(await AsyncStorage.getItem(KEY)).toBeNull();
    });

    it('asks to sign in again only when the user is back', async () => {
      const answer = later<never>();
      jest.mocked(createIssue).mockReturnValueOnce(answer.promise);
      await open(finished);
      await screen.findByText('Primăria S4');
      await send();
      await openAnother();
      await act(async () => answer.reject(new AuthError()));
      expect(screen).toHavePathname('/issues/other');
      await act(() => router.back());
      await waitFor(() => expect(screen).toHavePathnameWithParams('/login?next=new-issue'));
    });

    it('says when the user is back that it failed', async () => {
      const answer = later<never>();
      jest.mocked(createIssue).mockReturnValueOnce(answer.promise);
      await open(finished);
      await screen.findByText('Primăria S4');
      await send();
      await openAnother();
      await act(async () => answer.reject(new NetworkError()));
      expect(screen).toHavePathname('/issues/other');
      await act(() => router.back());
      expect(await screen.findByText(text.sendUnsure)).toBeOnTheScreen();
    });
  });

  const wasMarked = async () => {
    await act(async () => jest.advanceTimersByTime(1000));
    return parseDraft(await AsyncStorage.getItem(KEY))?.photos[0].isSent;
  };

  it.each([
    ['refused it', new ApiError(400, 'invalid'), false],
    ['asked for less', new ApiError(429, 'slow'), false],
    ['waited too long', new ApiError(408, 'timeout'), true],
    ['broke down', new ApiError(500, 'boom'), true],
    ['was not reached', new NetworkError(), true],
    ['was not asked, as nobody is signed in', new AuthError(), false],
  ])('knows whether a report may exist after the server %s', async (_, error, mayExist) => {
    jest.mocked(createIssue).mockRejectedValue(error);
    await open(finished);
    await screen.findByText('Primăria S4');
    await send();
    await waitFor(() => expect(createIssue).toHaveBeenCalled());
    expect(await wasMarked()).toBe(mayExist);
  });

  it('does not forget an earlier try that may have arrived when the next one is refused', async () => {
    jest.mocked(createIssue).mockRejectedValue(new ApiError(429, 'slow'));
    await open({ ...finished, photos: [{ ...photo('a'), isSent: true }] });
    await screen.findByText('Primăria S4');
    await send();
    await screen.findByText(Localization.errors.tooManyRequests);
    expect(await wasMarked()).toBe(true);
  });

  it.each([
    ['the server', new ApiError(401, '')],
    ['the app', new AuthError()],
  ])('asks to sign in again and keeps the report when %s finds no session', async (_, error) => {
    const answer = later<never>();
    jest.mocked(createIssue).mockReturnValueOnce(answer.promise);
    await open(finished);
    await screen.findByText('Primăria S4');
    await send();
    await act(async () => answer.reject(error));

    await waitFor(() => expect(screen).toHavePathnameWithParams('/login?next=new-issue'));
    expect(parseDraft(await AsyncStorage.getItem(KEY))?.photos).toHaveLength(1);
  });
});

describe('a screen reader', () => {
  const notes = () => announce.mock.calls.map(([note]) => note);

  it('hears on an iPhone why the report was not sent, each time', async () => {
    jest.mocked(createIssue).mockRejectedValue(new ApiError(418, 'no'));
    await open(finished);
    await screen.findByText('Primăria S4');
    expect(notes()).toEqual([]);
    await send();
    await screen.findByText(text.sendFailed);
    expect(notes()).toEqual([text.sendFailed]);
    await send();
    await screen.findByText(text.sendFailed);
    await waitFor(() => expect(notes()).toEqual([text.sendFailed, text.sendFailed]));
  });

  it('hears that the photos are awaited, and that one failed', async () => {
    const upload = later<string>();
    jest.mocked(uploadToStorage).mockReturnValue(upload.promise);
    await open({ ...finished, photos: [photo('a', null)] });
    await screen.findByText('Primăria S4');
    await send();
    expect(notes()).toEqual([text.sendAfterUpload]);
    await act(async () => upload.reject(new Error('offline')));
    await screen.findByText(text.uploadFailed);
    expect(notes()).toEqual([text.sendAfterUpload, text.uploadFailed]);
  });

  it('hears how the AI ended, but not what it did before the screen opened', async () => {
    const answer = later<AutofillResponse>();
    jest.mocked(autofillFromPhotos).mockReturnValue(answer.promise);
    await open({ ...EMPTY_DRAFT, photos: [photo('a')], place });
    await screen.findByText(text.autofilling);
    expect(notes()).toEqual([]);
    await act(async () => answer.resolve(response));
    expect(notes()).toEqual([text.autofilledWithDetails]);
    await rendered.unmount();

    announce.mockClear();
    await open(finished);
    await screen.findByText(text.autofilled);
    expect(notes()).toEqual([]);
  });

  it('hears it once on Android, from the text itself', async () => {
    const platform = jest.replaceProperty(Platform, 'OS', 'android');
    jest.mocked(createIssue).mockRejectedValue(new ApiError(418, 'no'));
    await open(finished);
    await screen.findByText('Primăria S4');
    await send();
    const message = await screen.findByText(text.sendFailed);
    expect(message.props.accessibilityLiveRegion).toBe('assertive');
    expect(notes()).toEqual([]);
    platform.restore();
  });
});

it('keeps the field being typed in above the keyboard', async () => {
  let height = 100;
  jest.spyOn(TextInput.State, 'currentlyFocusedInput').mockReturnValue({
    measureLayout: (_: unknown, onMeasured: (...frame: number[]) => void) =>
      onMeasured(0, 500, 300, height),
  } as never);
  await open(finished);
  await screen.findByText('Primăria S4');

  await tell('layout', text.autofilled, { layout: { height: 300 } });
  // The end of the field, with some room, at the end of the 300 points that are left.
  expect(scrollTo).toHaveBeenLastCalledWith({ y: 316, animated: true });
  // What is below the description has to be in sight too.
  await layOut(text.enhance, { height: 36 });
  expect(scrollTo).toHaveBeenLastCalledWith({ y: 352, animated: true });
  await tell('scroll', text.autofilled, { contentOffset: { x: 0, y: 352 } });

  // The text got longer.
  height = 124;
  await tell('contentSizeChange', text.autofilled);
  expect(scrollTo).toHaveBeenLastCalledWith({ y: 376, animated: true });

  // The start stays in sight when not all of it fits.
  height = 600;
  await tell('contentSizeChange', text.autofilled);
  expect(scrollTo).toHaveBeenLastCalledWith({ y: 484, animated: true });

  // Nothing moves for someone who is already further down.
  await tell('scroll', text.autofilled, { contentOffset: { x: 0, y: 700 } });
  await tell('contentSizeChange', text.autofilled);
  expect(scrollTo).toHaveBeenCalledTimes(4);
});

describe('what is missing', () => {
  it('is said next to the field, on the first tap on send', async () => {
    await open({ ...finished, fields: { ...finished.fields, title: ' ', description: 'Groapă' } });
    await screen.findByText('Primăria S4');
    await layOut(text.moreDetails, { y: 100 });
    await layOut(text.titleLabel, { y: 200 });
    await layOut(text.descriptionLabel, { y: 300 });
    expect(screen.queryByText(text.missingTitle)).toBeNull();
    const focused = { measureLayout: (_: unknown, onMeasured: (...frame: number[]) => void) => onMeasured(0, 900, 300, 100) };
    const focus = jest.spyOn(TextInput.State, 'currentlyFocusedInput').mockReturnValue(focused as never);
    jest.spyOn(Keyboard, 'dismiss').mockImplementation(() => void focus.mockReturnValue(null as never));
    await send();

    expect(screen.getByText(text.missingTitle)).toBeOnTheScreen();
    expect(screen.getByText(text.shortDescription(10))).toBeOnTheScreen();
    expect(screen.queryByText(text.missingCategory)).toBeNull();
    expect(scrollTo).toHaveBeenLastCalledWith({ y: 284, animated: true });
    // The new text made the form longer. The field with the cursor must not pull it back.
    await tell('contentSizeChange', text.moreDetails);
    expect(scrollTo).toHaveBeenLastCalledWith({ y: 284, animated: true });
    expect(createIssue).not.toHaveBeenCalled();

    await type(text.titleLabel, 'Groapă');
    expect(screen.queryByText(text.missingTitle)).toBeNull();
  });

  it('opens the screen that is missing, without a second copy of it', async () => {
    await open({ ...finished, place: null });
    expect(getScreens()).toEqual(['index', 'index', 'place']);

    await act(() => router.dismissTo('/'));
    await AsyncStorage.clear();
    openedCamera.mockClear();
    await act(() => router.push('/new-issue'));
    await act(() => router.push('/new-issue/details'));
    expect(getScreens()).toEqual(['index', 'index']);
    expect(openedCamera).toHaveBeenCalledTimes(1);
  });
});

describe('the fields', () => {
  it('mark what the AI was not sure of, also in the closed part', async () => {
    await open({
      ...finished,
      fields: { ...finished.fields, desiredOutcome: 'Repararea trotuarului' },
      autofill: { ...readBefore, unsureFields: ['title', 'desiredOutcome'] },
    });
    await screen.findByText('Primăria S4');
    expect(screen.queryByDisplayValue('Repararea trotuarului')).toBeNull();
    expect(screen.getAllByText(text.checkField)).toHaveLength(2);

    await fireEvent.press(screen.getByRole('button', { name: text.moreDetails }));
    expect(screen.getByDisplayValue('Repararea trotuarului')).toBeOnTheScreen();
    expect(screen.getAllByText(text.checkField)).toHaveLength(2);

    await type(text.titleLabel, 'Verificat');
    expect(screen.getAllByText(text.checkField)).toHaveLength(1);
  });

  it('count characters only near the limit', async () => {
    await open(finished);
    await screen.findByText('Primăria S4');
    await type(text.titleLabel, 'a'.repeat(100));
    expect(screen.queryByText(text.charCount(100, 150))).toBeNull();
    await type(text.titleLabel, 'a'.repeat(140));
    expect(screen.getByText(text.charCount(140, 150))).toBeOnTheScreen();
  });

  it('do not cut a longer title from the AI', async () => {
    await open({ ...finished, fields: { ...finished.fields, title: 'a'.repeat(180) } });
    await screen.findByText('Primăria S4');
    expect(screen.getByLabelText(text.titleLabel).props.maxLength).toBe(180);
  });
});

describe('autofill', () => {
  const unread: IssueDraft = { ...EMPTY_DRAFT, photos: [photo('a')], place };

  it('can be stopped, and never replaces what the user typed', async () => {
    const answer = later<AutofillResponse>();
    jest.mocked(autofillFromPhotos).mockReturnValue(answer.promise);
    await open(unread);
    await screen.findByText(text.autofilling);
    await type(text.titleLabel, 'Titlul meu');
    await act(async () => answer.resolve(response));

    expect(screen.getByDisplayValue('Titlul meu')).toBeOnTheScreen();
    expect(screen.getByDisplayValue('Trotuarul este blocat de mașini.')).toBeOnTheScreen();
    expect(screen.getByText(text.autofilledWithDetails)).toBeOnTheScreen();
  });

  it('leaves the form to someone who would rather write', async () => {
    jest.mocked(autofillFromPhotos).mockImplementation((_, signal) => {
      const answer = later<AutofillResponse>();
      signal?.addEventListener('abort', () => answer.reject(new NetworkError()));
      return answer.promise;
    });
    await open(unread);
    await fireEvent.press(await screen.findByRole('button', { name: text.writeMyself }));
    expect(screen.queryByText(text.autofilling)).toBeNull();
    expect(screen.queryByText(text.autofillFailed)).toBeNull();
    expect(screen.queryByText(text.autofilled)).toBeNull();
    expect(screen.getByLabelText(text.titleLabel).props.value).toBe('');
    // For someone who changes their mind.
    expect(await screen.findByRole('button', { name: text.autofill })).toBeOnTheScreen();
  });

  it('does not ask again after a no, but can still be asked for', async () => {
    await setAiConsent('ana', false);
    await open(unread);
    const button = await screen.findByRole('button', { name: text.autofill });
    expect(alert).not.toHaveBeenCalled();
    expect(autofillFromPhotos).not.toHaveBeenCalled();

    await act(async () => void fireEvent.press(button));
    await waitFor(() => expect(alert).toHaveBeenCalled());
    const buttons = alert.mock.lastCall?.[2] as AlertButton[];
    await act(async () => buttons.find((b) => b.text === Localization.aiConsent.accept)?.onPress?.());
    expect(await screen.findByDisplayValue('Mașini pe trotuar')).toBeOnTheScreen();
  });

  it('offers nothing while the question about consent is still open', async () => {
    await AsyncStorage.removeItem(`${AI_CONSENT_KEY}/ana`);
    await open(unread);
    await waitFor(() => expect(alert).toHaveBeenCalled());
    expect(screen.queryByRole('button', { name: text.autofill })).toBeNull();
  });

  it('says why it failed and can be tried again', async () => {
    jest.mocked(autofillFromPhotos).mockRejectedValueOnce(new NetworkError());
    await open(unread);
    await screen.findByText(text.autofillFailed);
    await fireEvent.press(screen.getByRole('button', { name: text.autofill }));
    expect(await screen.findByDisplayValue('Mașini pe trotuar')).toBeOnTheScreen();
  });

  it.each([
    ['nothing in the closed part', { urgency: null }, text.autofilled],
    ['the urgency', { urgency: 'Medium' }, text.autofilledWithDetails],
    ['who is affected', { urgency: null, communityImpact: 'Elevii.' }, text.autofilledWithDetails],
  ] as const)('says where to look when it filled in %s', async (_, filled, note) => {
    jest.mocked(autofillFromPhotos).mockResolvedValue({ ...response, ...filled });
    await open(unread);
    expect(await screen.findByText(note)).toBeOnTheScreen();
  });

  describe('says that a text is from the AI although a later reading', () => {
    // The photos of the draft are not the ones that were read.
    const readForOthers = {
      ...finished,
      photos: [photo('a'), photo('b')],
      autofill: { ...readBefore, filledFields: [...readBefore.filledFields, 'urgency' as const] },
    };

    it('was stopped', async () => {
      jest.mocked(autofillFromPhotos).mockReturnValue(new Promise(() => undefined));
      await open(readForOthers);
      await fireEvent.press(await screen.findByRole('button', { name: text.writeMyself }));
      expect(screen.getByText(text.autofilledWithDetails)).toBeOnTheScreen();
    });

    it('failed', async () => {
      jest.mocked(autofillFromPhotos).mockRejectedValue(new NetworkError());
      await open(readForOthers);
      const note = `${text.autofilledWithDetails} ${text.autofillAgainFailed}`;
      expect(await screen.findByText(note)).toBeOnTheScreen();
      expect(screen.getByRole('button', { name: text.autofill })).toBeOnTheScreen();
    });
  });

  it('does not claim to have written an empty report, and can be tried again', async () => {
    jest
      .mocked(autofillFromPhotos)
      .mockResolvedValueOnce({ ...response, title: null, description: null });
    await open(unread);
    await screen.findByText(text.autofillFailed);
    await fireEvent.press(screen.getByRole('button', { name: text.autofill }));
    expect(await screen.findByDisplayValue('Mașini pe trotuar')).toBeOnTheScreen();
  });

  it('asks about photos that show no public problem, and leaves the choices to the user', async () => {
    jest.mocked(autofillFromPhotos).mockResolvedValue({
      ...response,
      isCivicIssue: false,
      problemType: 'other',
      category: 'Other',
      urgency: 'Low',
      title: null,
      description: null,
    });
    await open(unread);
    expect(await screen.findByText(text.notCivic)).toBeOnTheScreen();
    await type(text.titleLabel, 'Felinar stins');
    await type(text.descriptionLabel, 'Strada e în beznă noaptea.');
    await send();
    expect(screen.getByText(text.missingCategory)).toBeOnTheScreen();

    await fireEvent.press(screen.getByRole('radio', { name: Localization.category.Infrastructure }));
    await screen.findByText('Primăria S4');
    await send();
    await waitFor(() => expect(createIssue).toHaveBeenCalled());
    expect(jest.mocked(createIssue).mock.calls[0][0]).toMatchObject({
      category: 'Infrastructure',
      urgency: 'Medium',
    });
  });

  const warnings = [text.facesVisible, text.platesVisible, text.facesAndPlatesVisible];
  const shownWarnings = (inPhotos: string) =>
    warnings.map((warn) => warn(inPhotos)).filter((note) => screen.queryByText(note));

  it.each([
    ['pothole', { facesVisible: true }, text.facesVisible],
    ['pothole', { licensePlatesVisible: true }, text.platesVisible],
    ['pothole', { facesVisible: true, licensePlatesVisible: true }, text.facesAndPlatesVisible],
    ['illegalParking', { facesVisible: true }, text.facesVisible],
    ['illegalParking', { licensePlatesVisible: true }, null],
    ['abandonedVehicle', { licensePlatesVisible: true }, null],
  ])('warns once about who can be recognised: %s %p', async (problemType, visible, expected) => {
    await open({ ...finished, autofill: { ...readBefore, problemType, ...visible } });
    await screen.findByText('Primăria S4');
    expect(shownWarnings('În fotografii')).toEqual(expected ? [expected('În fotografii')] : []);
  });

  it.each([
    ['one photo', ['b'], 'În fotografia 2'],
    ['more photos', ['c', 'a', 'd'], 'În fotografiile 1, 3 și 4'],
    ['photos of which one is deleted', ['gone', 'd'], 'În fotografia 4'],
  ])('names %s by their place in the strip', async (_, privatePhotoIds, inPhotos) => {
    const photos = ['a', 'b', 'c', 'd'].map((id) => photo(id));
    const autofill = {
      ...readBefore,
      photoIds: photos.map(({ id }) => id),
      facesVisible: true,
      licensePlatesVisible: true,
      // The list does not say which of them show plates, which are the evidence here.
      problemType: 'illegalParking',
      privatePhotoIds,
    };
    await open({ ...finished, photos, autofill });
    await screen.findByText('Primăria S4');
    expect(shownWarnings(inPhotos)).toEqual([text.facesAndPlatesVisible(inPhotos)]);
  });

  it('warns no more when the photos it was about are deleted', async () => {
    const autofill = { ...readBefore, facesVisible: true, privatePhotoIds: ['gone'] };
    await open({ ...finished, autofill });
    await screen.findByText('Primăria S4');
    expect(screen.queryByText(/pot fi recunoscute/)).toBeNull();
  });
});

/** A field has the focus. iOS reports its corrected word before the keyboard is gone. */
function holdKeyboard() {
  let onHide: () => void = () => undefined;
  const mocks = [
    jest
      .spyOn(TextInput.State, 'currentlyFocusedInput')
      .mockReturnValue({ measureLayout: jest.fn() } as never),
    jest.spyOn(Keyboard, 'dismiss').mockImplementation(() => undefined),
    jest.spyOn(Keyboard, 'addListener').mockImplementation((_, listener) => {
      onHide = listener as () => void;
      return { remove: jest.fn() } as never;
    }),
  ];
  return {
    close: async () => {
      await act(async () => onHide());
      mocks.forEach((mock) => mock.mockRestore());
    },
  };
}

it('sends the last word as the keyboard corrected it, also while photos upload', async () => {
  const upload = later<string>();
  jest.mocked(uploadToStorage).mockReturnValue(upload.promise);
  const keyboard = holdKeyboard();
  await open({ ...finished, photos: [photo('a', null)] });
  await screen.findByText('Primăria S4');
  await send();
  await type(text.descriptionLabel, 'Groapa e tot mai mare în fiecare zi.');
  await keyboard.close();
  await act(async () => upload.resolve('https://x/late.jpg'));
  await waitFor(() => expect(createIssue).toHaveBeenCalledTimes(1));
  expect(jest.mocked(createIssue).mock.calls[0][0].description).toBe(
    'Groapa e tot mai mare în fiecare zi.',
  );
});

it.each([
  ['opens the authorities', () => screen.getByText('Primăria S4')],
  ['asks for a better text', () => screen.getByRole('button', { name: text.enhance })],
])('does not send for someone who %s while the keyboard closes', async (_, getTarget) => {
  jest.mocked(enhanceText).mockReturnValue(new Promise(() => undefined));
  const keyboard = holdKeyboard();
  await open(finished);
  await screen.findByText('Primăria S4');
  await send();
  await fireEvent.press(getTarget());
  await keyboard.close();
  await act(async () => jest.advanceTimersByTime(1000));
  expect(createIssue).not.toHaveBeenCalled();
});

describe('improving the text', () => {
  const written = 'Groapa de la trecere e tot mai mare.';
  const improved: EnhanceTextResponse = {
    enhancedDescription: 'Groapa de lângă trecere se adâncește de la o zi la alta.',
    enhancedDesiredOutcome: null,
    enhancedCommunityImpact: null,
    usedOriginalText: false,
    warning: null,
    isRateLimited: false,
  };
  const improvedText = improved.enhancedDescription!;
  const withDetails: IssueDraft = {
    ...finished,
    fields: { ...finished.fields, desiredOutcome: 'Asfaltare', communityImpact: 'Pietonii' },
  };

  const enhanceButton = () => screen.getByRole('button', { name: text.enhance });
  const enhance = () => fireEvent.press(enhanceButton());
  const getDescription = () => screen.getByLabelText(text.descriptionLabel).props.value;
  async function openAndWrite(draft = finished) {
    await open(draft);
    await screen.findByText('Primăria S4');
    await type(text.descriptionLabel, written);
  }

  beforeEach(() => {
    jest.mocked(enhanceText).mockReset().mockResolvedValue(improved);
  });

  it('works on what the user edited, and sends neither the title nor the place', async () => {
    await openAndWrite();
    await enhance();
    expect(await screen.findByDisplayValue(improvedText)).toBeOnTheScreen();
    expect(screen.getByText(text.enhanced)).toBeOnTheScreen();
    expect(jest.mocked(enhanceText).mock.calls.map(([request]) => request)).toEqual([
      {
        description: written,
        desiredOutcome: null,
        communityImpact: null,
        category: 'Infrastructure',
      },
    ]);

    await send();
    await waitFor(() => expect(createIssue).toHaveBeenCalled());
    expect(jest.mocked(createIssue).mock.calls[0][0].description).toBe(improvedText);
  });

  it('says so when it also changed the closed part, and keeps what came back empty or too long', async () => {
    jest.mocked(enhanceText).mockResolvedValue({
      ...improved,
      enhancedDescription: 'a'.repeat(2001),
      enhancedDesiredOutcome: 'Asfaltarea trecerii.',
      enhancedCommunityImpact: ' ',
    });
    await openAndWrite(withDetails);
    await enhance();
    expect(await screen.findByText(text.enhancedWithDetails)).toBeOnTheScreen();
    expect(getDescription()).toBe(written);
    await fireEvent.press(screen.getByRole('button', { name: text.moreDetails }));
    expect(screen.getByDisplayValue('Asfaltarea trecerii.')).toBeOnTheScreen();
    expect(screen.getByDisplayValue('Pietonii')).toBeOnTheScreen();
  });

  it('can be taken back, until the user edits the new text', async () => {
    await openAndWrite();
    await enhance();
    await fireEvent.press(await screen.findByRole('button', { name: text.undoEnhance }));
    expect(getDescription()).toBe(written);
    expect(screen.queryByText(text.enhanced)).toBeNull();
    expect(screen.queryByRole('button', { name: text.undoEnhance })).toBeNull();

    await enhance();
    await screen.findByDisplayValue(improvedText);
    await type(text.descriptionLabel, `${improvedText} Ajutor!`);
    expect(screen.queryByText(text.enhanced)).toBeNull();
    expect(screen.queryByRole('button', { name: text.undoEnhance })).toBeNull();
  });

  it('cannot be taken back by halves: an edit ends it for the closed part too', async () => {
    jest.mocked(enhanceText).mockResolvedValue({
      ...improved,
      enhancedDesiredOutcome: 'Asfaltarea trecerii.',
    });
    await openAndWrite(withDetails);
    await enhance();
    await screen.findByText(text.enhancedWithDetails);
    await type(text.descriptionLabel, `${improvedText} Ajutor!`);
    expect(screen.queryByText(text.enhancedWithDetails)).toBeNull();
    expect(screen.queryByRole('button', { name: text.undoEnhance })).toBeNull();
  });

  it('can still be taken back after a look at the map', async () => {
    await openAndWrite();
    await enhance();
    await screen.findByDisplayValue(improvedText);
    await act(() => router.dismissTo('/new-issue/place'));
    await act(() => router.navigate('/new-issue/details'));
    await fireEvent.press(await screen.findByRole('button', { name: text.undoEnhance }));
    expect(getDescription()).toBe(written);
    expect(announce).toHaveBeenLastCalledWith(text.enhanceUndone);
  });

  it('says nothing about it when the screen opens later', async () => {
    await open({
      ...finished,
      fields: { ...finished.fields, description: improvedText },
      textsBefore: { description: written },
    });
    expect(await screen.findByText(text.enhanced)).toBeOnTheScreen();
    expect(announce).not.toHaveBeenCalledWith(text.enhanced);
  });

  it('works on the last word as the keyboard corrected it', async () => {
    const keyboard = holdKeyboard();
    await openAndWrite();
    await enhance();
    expect(enhanceText).not.toHaveBeenCalled();
    await type(text.descriptionLabel, `${written} Și adâncă.`);
    await keyboard.close();
    expect(await screen.findByDisplayValue(improvedText)).toBeOnTheScreen();
    expect(jest.mocked(enhanceText).mock.calls[0][0].description).toBe(`${written} Și adâncă.`);
    expect(announce).not.toHaveBeenCalledWith(text.enhanceInterrupted);
  });

  it('says that a text was clear already', async () => {
    jest.mocked(enhanceText).mockResolvedValue({ ...improved, enhancedDescription: written });
    await openAndWrite();
    await enhance();
    expect(await screen.findByText(text.enhanceUnchanged)).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: text.undoEnhance })).toBeNull();
  });

  it('does not count a space at the end as another text', async () => {
    jest.mocked(enhanceText).mockResolvedValue({ ...improved, enhancedDesiredOutcome: 'Asfaltare' });
    await openAndWrite({
      ...withDetails,
      fields: { ...withDetails.fields, desiredOutcome: 'Asfaltare ' },
    });
    await enhance();
    expect(await screen.findByText(text.enhanced)).toBeOnTheScreen();
  });

  it('leads back to the text of the user also after the second time', async () => {
    await openAndWrite();
    await enhance();
    await screen.findByDisplayValue(improvedText);
    jest.mocked(enhanceText).mockResolvedValue({ ...improved, enhancedDescription: 'Și mai bine scris.' });
    await enhance();
    await screen.findByDisplayValue('Și mai bine scris.');
    await fireEvent.press(screen.getByRole('button', { name: text.undoEnhance }));
    expect(getDescription()).toBe(written);
  });

  it('stops when the user types in the meantime, and says so', async () => {
    const answer = later<EnhanceTextResponse>();
    jest.mocked(enhanceText).mockReturnValue(answer.promise);
    await openAndWrite(withDetails);
    await enhance();
    expect(await screen.findByText(text.enhancing)).toBeOnTheScreen();
    expect(enhanceButton()).toBeDisabled();
    // The title is not part of it.
    await type(text.titleLabel, 'Groapă adâncă');
    expect(screen.getByText(text.enhancing)).toBeOnTheScreen();

    await type(text.descriptionLabel, `${written} Și`);
    expect(jest.mocked(enhanceText).mock.calls[0][1]?.aborted).toBe(true);
    await type(text.descriptionLabel, `${written} Și mai adâncă.`);
    expect(screen.getByText(text.enhanceInterrupted)).toBeOnTheScreen();
    await act(async () => answer.resolve({ ...improved, enhancedDesiredOutcome: 'Altceva' }));
    expect(getDescription()).toBe(`${written} Și mai adâncă.`);
    expect(screen.queryByRole('button', { name: text.undoEnhance })).toBeNull();
    expect(enhanceButton()).toBeEnabled();

    jest.mocked(enhanceText).mockResolvedValue(improved);
    await enhance();
    expect(await screen.findByText(text.enhanced)).toBeOnTheScreen();
  });

  it('forgets a failure once the text is another one', async () => {
    jest.mocked(enhanceText).mockRejectedValue(new NetworkError());
    await openAndWrite();
    await enhance();
    await screen.findByText(text.enhanceFailed);
    await type(text.descriptionLabel, `${written} Și mai adâncă.`);
    expect(screen.queryByText(text.enhanceFailed)).toBeNull();

    jest.mocked(enhanceText).mockResolvedValueOnce(improved);
    await enhance();
    await screen.findByText(text.enhanced);
    announce.mockClear();
    const answer = later<EnhanceTextResponse>();
    jest.mocked(enhanceText).mockReturnValueOnce(answer.promise);
    await enhance();
    await screen.findByText(text.enhancing);
    await act(async () => answer.reject(new NetworkError()));
    await screen.findByText(text.enhanceFailed);
    expect(announce.mock.calls).toEqual([[text.enhancing], [text.enhanceFailed]]);
    await fireEvent.press(screen.getByRole('button', { name: text.undoEnhance }));
    expect(screen.queryByText(text.enhanceFailed)).toBeNull();
  });

  it.each([
    ['is over the limit', () => Promise.reject(new ApiError(429, 'slow')), Localization.errors.tooManyRequests],
    ['has no connection', () => Promise.reject(new NetworkError()), text.enhanceFailed],
    [
      'gets its own text back',
      async () => ({ ...improved, enhancedDescription: written, usedOriginalText: true }),
      text.enhanceFailed,
    ],
  ])('says each time that it did not work when it %s', async (_, respond, message) => {
    jest.mocked(enhanceText).mockImplementation(respond);
    await openAndWrite();
    const getFailures = () => announce.mock.calls.filter(([said]) => said === message);
    for (const count of [1, 2]) {
      await enhance();
      expect(await screen.findByText(message)).toBeOnTheScreen();
      await waitFor(() => expect(getFailures()).toHaveLength(count));
    }
    expect(getDescription()).toBe(written);
    expect(screen.queryByRole('button', { name: text.undoEnhance })).toBeNull();
    expect(alert).not.toHaveBeenCalled();
  });

  it('asks again after a no, and sends nothing without a yes', async () => {
    await setAiConsent('ana', false);
    await openAndWrite();
    const answerWith = async (label: string) => {
      const button = enhanceButton();
      await act(async () => void fireEvent.press(button));
      await waitFor(() => expect(alert).toHaveBeenCalled());
      const buttons = alert.mock.lastCall?.[2] as AlertButton[];
      await act(async () => buttons.find((b) => b.text === label)?.onPress?.());
      alert.mockClear();
    };
    await answerWith(Localization.aiConsent.decline);
    expect(enhanceText).not.toHaveBeenCalled();
    expect(getDescription()).toBe(written);

    await answerWith(Localization.aiConsent.accept);
    expect(await screen.findByDisplayValue(improvedText)).toBeOnTheScreen();
  });

  it('changes nothing anymore once the user pressed send', async () => {
    const upload = later<string>();
    const answer = later<EnhanceTextResponse>();
    jest.mocked(uploadToStorage).mockReturnValue(upload.promise);
    jest.mocked(enhanceText).mockReturnValue(answer.promise);
    await openAndWrite({ ...finished, photos: [photo('a', null)] });
    await enhance();
    await waitFor(() => expect(enhanceText).toHaveBeenCalled());
    await send();
    expect(jest.mocked(enhanceText).mock.calls[0][1]?.aborted).toBe(true);
    await act(async () => answer.resolve(improved));
    await act(async () => upload.resolve('https://x/late.jpg'));

    await waitFor(() => expect(createIssue).toHaveBeenCalledTimes(1));
    expect(jest.mocked(createIssue).mock.calls[0][0].description).toBe(written);
  });

  it('calls off a report that waits for its photos', async () => {
    const upload = later<string>();
    jest.mocked(uploadToStorage).mockReturnValue(upload.promise);
    await openAndWrite({ ...finished, photos: [photo('a', null)] });
    await send();
    await enhance();
    await screen.findByDisplayValue(improvedText);
    await act(async () => upload.resolve('https://x/late.jpg'));
    await act(async () => jest.advanceTimersByTime(1000));
    expect(createIssue).not.toHaveBeenCalled();
  });

  it('does not call it a failure when the user pressed send first', async () => {
    jest.mocked(enhanceText).mockImplementation((_, signal) => {
      const answer = later<EnhanceTextResponse>();
      signal?.addEventListener('abort', () => answer.reject(new NetworkError()));
      return answer.promise;
    });
    jest.mocked(uploadToStorage).mockReturnValue(new Promise(() => undefined));
    await openAndWrite({ ...finished, photos: [photo('a', null)] });
    await enhance();
    await waitFor(() => expect(enhanceText).toHaveBeenCalled());
    await send();
    await screen.findByText(text.sendAfterUpload);
    expect(screen.queryByText(text.enhanceFailed)).toBeNull();
    expect(enhanceButton()).toBeEnabled();
  });

  it('ends when the screen is left', async () => {
    jest.mocked(enhanceText).mockReturnValue(new Promise(() => undefined));
    await openAndWrite();
    await enhance();
    await waitFor(() => expect(enhanceText).toHaveBeenCalled());
    await act(() => router.back());
    expect(jest.mocked(enhanceText).mock.calls[0][1]?.aborted).toBe(true);
  });

  it('is offered once there is enough text and the photos are read', async () => {
    const answer = later<AutofillResponse>();
    jest.mocked(autofillFromPhotos).mockReturnValue(answer.promise);
    await open({ ...EMPTY_DRAFT, photos: [photo('a')], place });
    await screen.findByText(text.autofilling);
    await type(text.descriptionLabel, written);
    expect(screen.queryByRole('button', { name: text.enhance })).toBeNull();
    await act(async () => answer.reject(new NetworkError()));
    await screen.findByText(text.autofillFailed);
    await type(text.descriptionLabel, 'Groapă');
    expect(screen.queryByRole('button', { name: text.enhance })).toBeNull();

    await type(text.descriptionLabel, written);
    await enhance();
    await screen.findByDisplayValue(improvedText);
    // Nobody chose a category yet.
    expect(jest.mocked(enhanceText).mock.calls[0][0].category).toBe('Other');
  });
});

describe('authorities', () => {
  it('follow the category until the user chooses them', async () => {
    jest.mocked(getSuggestedAuthorities).mockImplementation(async ({ problemType, category }) => [
      authority(problemType ? 'După problemă' : `După ${category}`),
    ]);
    await open(finished);
    await screen.findByText('După problemă');
    await fireEvent.press(screen.getByRole('radio', { name: Localization.category.Safety }));
    await screen.findByText('După Safety');

    await fireEvent.press(getAuthorities());
    await fireEvent.press(await screen.findByRole('checkbox', { name: 'După Safety' }));
    await fireEvent.press(screen.getByRole('button', { name: text.done }));
    await fireEvent.press(screen.getByRole('radio', { name: Localization.category.Other }));
    await waitFor(() =>
      expect(getSuggestedAuthorities).toHaveBeenCalledWith(expect.objectContaining({ category: 'Other' })),
    );
    expect(await screen.findByText(text.noAuthorities)).toBeOnTheScreen();
  });

  it('are never the ones of an earlier category', async () => {
    const answer = later<SuggestedAuthorityResponse[]>();
    await open(finished);
    await screen.findByText('Primăria S4');
    jest.mocked(getSuggestedAuthorities).mockReturnValue(answer.promise);
    await fireEvent.press(screen.getByRole('radio', { name: Localization.category.Safety }));
    await send();
    expect(createIssue).not.toHaveBeenCalled();

    await act(async () => answer.resolve([authority('Poliția')]));
    await waitFor(() => expect(createIssue).toHaveBeenCalledTimes(1));
    expect(jest.mocked(createIssue).mock.calls[0][0].authorities).toEqual([
      { authorityId: 'id-Poliția', customName: null, customEmail: null },
    ]);
  });

  it('of an earlier category are not used when the new ones can not be loaded', async () => {
    const answer = later<never>();
    await open(finished);
    await screen.findByText('Primăria S4');
    jest.mocked(getSuggestedAuthorities).mockReturnValue(answer.promise);
    await fireEvent.press(screen.getByRole('radio', { name: Localization.category.Safety }));
    await send();
    await act(async () => answer.reject(new NetworkError()));

    expect(await screen.findByText(text.authoritiesFailed)).toBeOnTheScreen();
    await act(async () => jest.advanceTimersByTime(1000));
    expect(createIssue).not.toHaveBeenCalled();
    await send();
    expect(createIssue).not.toHaveBeenCalled();
  });

  it('can be loaded again after a failure', async () => {
    jest.mocked(getSuggestedAuthorities).mockRejectedValueOnce(new NetworkError());
    await open(finished);
    await screen.findByText(text.authoritiesFailed);
    await fireEvent.press(screen.getByRole('button', { name: Localization.actions.retry }));
    expect(await screen.findByText('Primăria S4')).toBeOnTheScreen();
    expect(screen.queryByText(text.authoritiesFailed)).toBeNull();
  });

  it('are shown before they are used, when they came only after a second try', async () => {
    const answer = later<never>();
    jest.mocked(getSuggestedAuthorities).mockReturnValueOnce(answer.promise);
    await open(finished);
    await send();
    await act(async () => answer.reject(new NetworkError()));
    await fireEvent.press(await screen.findByRole('button', { name: Localization.actions.retry }));

    await screen.findByText('Primăria S4');
    expect(createIssue).not.toHaveBeenCalled();
  });
});

it('goes back to the camera and to the place that are already open', async () => {
  await open(finished);
  await screen.findByText('Primăria S4');
  await fireEvent.press(screen.getByLabelText(new RegExp(`^${text.placeLabel}`)));
  expect(getScreens()).toEqual(['index', 'index', 'place']);

  await act(() => router.push('/new-issue/details'));
  await fireEvent.press(screen.getByRole('button', { name: text.photo(1) }));
  expect(getScreens()).toEqual(['index', 'index']);
  expect(openedCamera).toHaveBeenCalledTimes(1);
});
