import AsyncStorage from '@react-native-async-storage/async-storage';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { router, Stack } from 'expo-router';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import { useEffect } from 'react';
import { Alert, type AlertButton, ScrollView, Text, TextInput } from 'react-native';

import NewIssueLayout from '@/app/new-issue/_layout';
import AuthoritiesScreen from '@/app/new-issue/authorities';
import DetailsScreen from '@/app/new-issue/details';
import { Localization } from '@/constants/localization';
import { AI_PHOTO_CONSENT_KEY } from '@/constants/storage-keys';
import { getSuggestedAuthorities } from '@/services/authorities';
import { autofillFromPhotos } from '@/services/autofill';
import { ApiError, AuthError, NetworkError } from '@/services/errors';
import { createIssue } from '@/services/issues';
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
import { setAiConsent } from '@/utils/ai-consent';
import { uploadToStorage } from '@/utils/photo-upload';

jest.mock('@/store/auth-context', () => ({
  useAuth: () => ({ user: { id: 'ana' }, loading: false }),
}));
jest.mock('@/services/issues', () => ({ createIssue: jest.fn() }));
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
  status: 'done',
  isCivicIssue: true,
  problemType: 'pothole',
  category: 'Infrastructure',
  unsureFields: [],
  facesVisible: false,
  licensePlatesVisible: false,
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
const layOut = (label: string, layout: { y: number }) => tell('layout', label, { layout });
const getAuthorities = () => screen.getByLabelText(new RegExp(`^${text.authoritiesLabel}`));

beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
  await setAiConsent('ana', true);
  alert.mockImplementation(() => undefined);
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
    await fireEvent.press(screen.getByRole('button', { name: text.uploadingPhotos }));
    expect(screen.getByText(text.sendAfterUpload)).toBeOnTheScreen();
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
    await fireEvent.press(screen.getByRole('button', { name: text.uploadingPhotos }));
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
    await fireEvent.press(screen.getByRole('button', { name: text.uploadingPhotos }));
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
    await fireEvent.press(screen.getByRole('button', { name: text.uploadingPhotos }));
    await act(async () => answer.resolve(response));
    await act(async () => upload.resolve('https://x/late.jpg'));

    await waitFor(() => expect(createIssue).toHaveBeenCalledTimes(1));
    expect(jest.mocked(createIssue).mock.calls[0][0].title).toBe('Groapă în carosabil');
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
    ['an unknown error', new ApiError(500, 'boom'), text.sendFailed],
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
  await tell('scroll', text.autofilled, { contentOffset: { x: 0, y: 316 } });

  // The text got longer.
  height = 124;
  await tell('contentSizeChange', text.autofilled);
  expect(scrollTo).toHaveBeenLastCalledWith({ y: 340, animated: true });

  // The start stays in sight when not all of it fits.
  height = 600;
  await tell('contentSizeChange', text.autofilled);
  expect(scrollTo).toHaveBeenLastCalledWith({ y: 484, animated: true });

  // Nothing moves for someone who is already further down.
  await tell('scroll', text.autofilled, { contentOffset: { x: 0, y: 700 } });
  await tell('contentSizeChange', text.autofilled);
  expect(scrollTo).toHaveBeenCalledTimes(3);
});

describe('what is missing', () => {
  it('is said next to the field, on the first tap on send', async () => {
    await open({ ...finished, fields: { ...finished.fields, title: ' ', description: 'Groapă' } });
    await screen.findByText('Primăria S4');
    await layOut(text.moreDetails, { y: 100 });
    await layOut(text.titleLabel, { y: 200 });
    await layOut(text.descriptionLabel, { y: 300 });
    expect(screen.queryByText(text.missingTitle)).toBeNull();
    await send();

    expect(screen.getByText(text.missingTitle)).toBeOnTheScreen();
    expect(screen.getByText(text.shortDescription(10))).toBeOnTheScreen();
    expect(screen.queryByText(text.missingCategory)).toBeNull();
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
    expect(screen.getByText(text.autofilled)).toBeOnTheScreen();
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
    await AsyncStorage.removeItem(`${AI_PHOTO_CONSENT_KEY}/ana`);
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

  it('asks about photos that show no public problem, without stopping anyone', async () => {
    await open({ ...finished, autofill: { ...readBefore, isCivicIssue: false } });
    expect(await screen.findByText(text.notCivic)).toBeOnTheScreen();
    await screen.findByText('Primăria S4');
    await send();
    await waitFor(() => expect(createIssue).toHaveBeenCalled());
  });

  it.each([
    ['pothole', { facesVisible: true }, text.facesVisible],
    ['pothole', { licensePlatesVisible: true }, text.platesVisible],
    ['pothole', { facesVisible: true, licensePlatesVisible: true }, text.facesAndPlatesVisible],
    ['illegalParking', { facesVisible: true, licensePlatesVisible: true }, text.facesVisible],
    ['illegalParking', { licensePlatesVisible: true }, null],
    ['abandonedVehicle', { licensePlatesVisible: true }, null],
  ])('warns once about who can be recognised: %s %p', async (problemType, visible, expected) => {
    await open({ ...finished, autofill: { ...readBefore, problemType, ...visible } });
    await screen.findByText('Primăria S4');
    const all = [text.facesVisible, text.platesVisible, text.facesAndPlatesVisible];
    expect(all.filter((note) => screen.queryByText(note))).toEqual(expected ? [expected] : []);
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
