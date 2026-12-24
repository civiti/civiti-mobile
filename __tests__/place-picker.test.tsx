import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { AccessibilityInfo } from 'react-native';

import PlaceScreen from '@/app/new-issue/place';
import { PlacePicker } from '@/components/place-picker';
import { Localization } from '@/constants/localization';
import { NetworkError } from '@/services/errors';
import { getPlaceAt, suggestPlaces } from '@/services/places';
import { EMPTY_DRAFT, type DraftPhoto, type IssueDraft } from '@/store/issue-draft';
import type { PlaceAtPoint, PlaceSuggestion } from '@/types/places';
import { getDevicePosition, type DevicePosition } from '@/utils/device-position';

const mockAnimateToRegion = jest.fn();
jest.mock('react-native-maps', () => {
  const { useImperativeHandle } = jest.requireActual('react');
  const { View } = jest.requireActual('react-native');
  function MapView({ ref, ...props }: { ref: unknown }) {
    useImperativeHandle(ref, () => ({ animateToRegion: mockAnimateToRegion }));
    return <View {...props} />;
  }
  return { __esModule: true, default: MapView };
});
const mockRouter = { navigate: jest.fn(), back: jest.fn() };
const mockRedirect = jest.fn();
jest.mock('expo-router', () => ({
  useRouter: () => mockRouter,
  Redirect: ({ href }: { href: string }) => {
    mockRedirect(href);
    return null;
  },
}));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('@/services/places', () => ({ getPlaceAt: jest.fn(), suggestPlaces: jest.fn() }));
jest.mock('@/utils/device-position', () => ({ getDevicePosition: jest.fn() }));
let mockDraft: { draft: IssueDraft; isLoading: boolean; setPlace: jest.Mock };
jest.mock('@/store/issue-draft-context', () => ({ useIssueDraft: () => mockDraft }));

const text = Localization.newIssue;
const PHOTO_SPOT = { latitude: 44.43, longitude: 26.1 };
const ELSEWHERE = { latitude: 44.45, longitude: 26.12 };
const attribution = '© OpenStreetMap contributors (ODbL)';
const answer: PlaceAtPoint = {
  inServiceArea: true,
  district: 'Sector 1',
  address: 'Bulevardul Dacia 71, București',
  street: 'Bulevardul Dacia',
  houseNumber: '71',
  distanceMeters: 7,
  nearDistrictBorder: false,
  nearbyDistricts: [],
  attribution,
};
const other = { ...answer, address: 'Strada Lizeanu 2, București', district: 'Sector 2' };
const suggestion: PlaceSuggestion = {
  label: 'Strada Reșița 14',
  secondaryText: 'Sector 4',
  kind: 'address',
  address: 'Strada Reșița 14, București',
  latitude: 44.38429,
  longitude: 26.10154,
  district: 'Sector 4',
  isExact: true,
};

let client: QueryClient;
const onConfirm = jest.fn();
type Props = Partial<Parameters<typeof PlacePicker>[0]>;

const show = (element: React.ReactElement) =>
  render(<QueryClientProvider client={client}>{element}</QueryClientProvider>);
const open = (props: Props = {}) =>
  show(
    <PlacePicker
      initialPlace={null}
      startPosition={{ ...PHOTO_SPOT, isPrecise: true }}
      onConfirm={onConfirm}
      onBack={jest.fn()}
      {...props}
    />,
  );

// Apple Maps never says that a move was made by hand, so neither does this map.
const isGesture = false;
const getMap = () => screen.getByTestId('place-map', { includeHiddenElements: true });
const slideMap = (to: object) => fireEvent(getMap(), 'regionChange', to, { isGesture });
const stopMap = (at: object) => fireEvent(getMap(), 'regionChangeComplete', at, { isGesture });
async function moveMap(to: object) {
  await slideMap(to);
  await stopMap(to);
}
/** What the real map does after it was sent somewhere. */
const arrive = () => {
  const { latitude, longitude, ...deltas } = mockAnimateToRegion.mock.lastCall?.[0];
  return stopMap({ latitude: latitude + 1e-7, longitude: longitude - 1e-7, ...deltas });
};

const openSearch = (label: string) => fireEvent.press(screen.getByRole('button', { name: label }));
const type = (value: string) =>
  fireEvent.changeText(screen.getByLabelText(text.searchPlaceholder), value);
async function pickSuggestion() {
  await openSearch(answer.address!);
  await type('resita 14');
  await fireEvent.press(await screen.findByText(suggestion.label));
}
const confirm = () => fireEvent.press(screen.getByRole('button', { name: text.confirmPlace }));
const expectBlocked = () =>
  expect(screen.getByRole('button', { name: text.confirmPlace })).toBeDisabled();

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  client = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity, retryDelay: 0 } } });
  jest
    .mocked(getPlaceAt)
    .mockImplementation(async ({ latitude }) => (latitude > 44.44 ? other : answer));
  jest.mocked(suggestPlaces).mockResolvedValue({ items: [suggestion], attribution });
});
afterEach(() => client.clear());

it('confirms the address and the sector at the photo with one tap', async () => {
  await open();
  await screen.findByText(answer.address!);
  expect(screen.getByText('Sector 1')).toBeOnTheScreen();
  expect(screen.getByText(attribution)).toBeOnTheScreen();
  expect(screen.queryByText(text.moveMap)).toBeNull();

  await confirm();
  expect(onConfirm).toHaveBeenCalledWith({
    ...PHOTO_SPOT,
    address: answer.address,
    district: 'Sector 1',
  });
});

it('can not confirm before the address and the sector are known', async () => {
  let finish = (_: PlaceAtPoint) => undefined as void;
  jest.mocked(getPlaceAt).mockReturnValue(new Promise((resolve) => (finish = resolve)));
  await open();
  expect(screen.getByText(text.findingAddress)).toBeOnTheScreen();
  expectBlocked();

  await act(async () => finish(answer));
  await screen.findByText(answer.address!);
  await confirm();
  expect(onConfirm).toHaveBeenCalled();
});

describe('search', () => {
  it('keeps the address and the sector that were picked after the map stops there', async () => {
    await open();
    await screen.findByText(answer.address!);
    await stopMap(PHOTO_SPOT);
    await pickSuggestion();

    expect(mockAnimateToRegion.mock.lastCall?.[0]).toMatchObject({
      latitude: suggestion.latitude,
      longitude: suggestion.longitude,
    });
    await arrive();
    expect(getPlaceAt).toHaveBeenCalledTimes(1);
    expect(screen.getByText(attribution)).toBeOnTheScreen();

    await confirm();
    expect(onConfirm).toHaveBeenCalledWith({
      latitude: expect.closeTo(suggestion.latitude, 5),
      longitude: expect.closeTo(suggestion.longitude, 5),
      address: suggestion.address,
      district: 'Sector 4',
    });
  });

  it('goes to a suggestion that was picked before the map was ready', async () => {
    await open({ startPosition: null });
    await type('resita 14');
    await fireEvent.press(await screen.findByText(suggestion.label));
    // The real map ignores a move before it is ready, and then opens on the city.
    await stopMap({ latitude: 44.4268, longitude: 26.1025 });
    expect(mockAnimateToRegion).toHaveBeenCalledTimes(2);
    await arrive();

    await confirm();
    expect(onConfirm).toHaveBeenCalledWith({
      latitude: expect.closeTo(suggestion.latitude, 5),
      longitude: expect.closeTo(suggestion.longitude, 5),
      address: suggestion.address,
      district: 'Sector 4',
    });
  });

  it('asks once after a pause, near the middle of the map', async () => {
    await open();
    await screen.findByText(answer.address!);
    await moveMap(ELSEWHERE);
    await screen.findByText(other.address!);
    await openSearch(other.address!);
    await type('r');
    await type('re');
    await type(' res ');
    await screen.findByText(suggestion.label);

    expect(suggestPlaces).toHaveBeenCalledTimes(1);
    expect(suggestPlaces).toHaveBeenCalledWith('res', ELSEWHERE, expect.anything());
    expect(screen.getByText(attribution)).toBeOnTheScreen();
  });

  it('never shows an older answer over a newer one', async () => {
    const answers: Record<string, (label: string) => void> = {};
    jest.mocked(suggestPlaces).mockImplementation(
      (query) =>
        new Promise((resolve) => {
          answers[query] = (label) =>
            resolve({ items: [{ ...suggestion, label, address: label }], attribution });
        }),
    );
    await open({ startPosition: null });
    await type('res');
    await waitFor(() => expect(answers.res).toBeDefined());
    await type('resita');
    await waitFor(() => expect(answers.resita).toBeDefined());

    await act(async () => answers.resita('Strada Nouă'));
    await screen.findByText('Strada Nouă');
    await act(async () => answers.res('Strada Veche'));
    expect(screen.getByText('Strada Nouă')).toBeOnTheScreen();
    expect(screen.queryByText('Strada Veche')).toBeNull();
  });

  it('keeps a street that is missing from the list, with the sector of the pin', async () => {
    jest.mocked(suggestPlaces).mockResolvedValue({ items: [], attribution });
    await open();
    await screen.findByText(answer.address!);
    await openSearch(answer.address!);
    await type('  Aleea  Nouă 3 ');
    expect(await screen.findByText(text.noResults)).toBeOnTheScreen();
    await fireEvent.press(screen.getByText(text.useTypedAddress('Aleea Nouă 3')));

    expect(mockAnimateToRegion).not.toHaveBeenCalled();
    await confirm();
    expect(onConfirm).toHaveBeenCalledWith({
      ...PHOTO_SPOT,
      address: 'Aleea Nouă 3',
      district: 'Sector 1',
    });
  });

  it('does not offer the typed text when it is one of the suggestions', async () => {
    await open({ startPosition: null });
    await type('strada resita 14');
    await screen.findByText(suggestion.label);
    expect(screen.queryByText(text.useTypedAddress('strada resita 14'))).toBeNull();
  });

  it('says when it has no connection and tries again', async () => {
    jest.mocked(suggestPlaces).mockRejectedValue(new NetworkError());
    await open({ startPosition: null });
    await type('res');
    await screen.findByText(text.searchFailed);

    jest.mocked(suggestPlaces).mockResolvedValue({ items: [suggestion], attribution });
    await fireEvent.press(screen.getByText(Localization.actions.retry));
    expect(await screen.findByText(suggestion.label)).toBeOnTheScreen();
    expect(screen.queryByText(text.searchFailed)).toBeNull();
  });
});

describe('moving the map', () => {
  it('updates the address and the sector', async () => {
    await open();
    await screen.findByText(answer.address!);
    await stopMap(PHOTO_SPOT);
    await slideMap(ELSEWHERE);
    expectBlocked();
    await stopMap(ELSEWHERE);

    await screen.findByText(other.address!);
    await confirm();
    expect(onConfirm).toHaveBeenCalledWith({
      ...ELSEWHERE,
      address: other.address,
      district: 'Sector 2',
    });
  });

  it('keeps a picked address, takes the new sector and offers the address at the pin', async () => {
    await open();
    await screen.findByText(answer.address!);
    await pickSuggestion();
    await arrive();
    await moveMap(ELSEWHERE);

    await screen.findByText(text.addressAtPin(other.address!));
    expect(screen.getByText(suggestion.address)).toBeOnTheScreen();
    await confirm();
    expect(onConfirm).toHaveBeenLastCalledWith({
      ...ELSEWHERE,
      address: suggestion.address,
      district: 'Sector 2',
    });

    await fireEvent.press(screen.getByText(text.useAddressAtPin));
    await confirm();
    expect(onConfirm).toHaveBeenLastCalledWith({
      ...ELSEWHERE,
      address: other.address,
      district: 'Sector 2',
    });
  });

  it('back to where it opened counts too, after a suggestion was picked', async () => {
    await open();
    await screen.findByText(answer.address!);
    await stopMap(PHOTO_SPOT);
    await pickSuggestion();
    await arrive();
    await moveMap(PHOTO_SPOT);
    await screen.findByText(text.addressAtPin(answer.address!));
    await confirm();
    expect(onConfirm).toHaveBeenCalledWith(expect.objectContaining({ ...PHOTO_SPOT, district: 'Sector 1' }));
  });

  it('blocks a place outside the city', async () => {
    const outside = { ...answer, inServiceArea: false, district: null, address: null };
    jest.mocked(getPlaceAt).mockResolvedValue(outside);
    await open();
    expect(await screen.findByText(text.outsideArea)).toBeOnTheScreen();
    expectBlocked();
  });

  it('tries again when the lookup fails', async () => {
    jest.mocked(getPlaceAt).mockRejectedValue(new NetworkError());
    await open();
    await screen.findByText(text.addressFailed);
    expectBlocked();

    jest.mocked(getPlaceAt).mockResolvedValue(answer);
    await fireEvent.press(screen.getByText(Localization.actions.retry));
    expect(await screen.findByText(answer.address!)).toBeOnTheScreen();
  });

  it('takes a saved address along before the server has said whether it came from the pin', async () => {
    jest
      .mocked(getPlaceAt)
      .mockImplementation(({ latitude }) =>
        latitude > 44.44 ? Promise.resolve(other) : new Promise(() => undefined),
      );
    await open({ initialPlace: { ...PHOTO_SPOT, address: answer.address!, district: 'Sector 1' } });
    await moveMap(ELSEWHERE);
    await screen.findByText(other.address!);
    await confirm();
    expect(onConfirm).toHaveBeenCalledWith({
      ...ELSEWHERE,
      address: other.address,
      district: 'Sector 2',
    });
  });
});

describe('without a connection', () => {
  beforeEach(() => {
    jest.mocked(getPlaceAt).mockRejectedValue(new NetworkError());
    jest.mocked(suggestPlaces).mockRejectedValue(new NetworkError());
  });
  const typeAddress = async (address: string) => {
    await openSearch(text.searchPlaceholder);
    await type(address);
    await fireEvent.press(await screen.findByText(text.useTypedAddress(address)));
  };

  it('goes on with a typed address and a chosen sector', async () => {
    await open();
    await screen.findByText(text.chooseDistrict);
    expect(screen.getAllByRole('radio')).toHaveLength(6);
    await typeAddress('Strada Reșița 14');
    expectBlocked();

    await fireEvent.press(screen.getByRole('radio', { name: 'Sector 4' }));
    expect(screen.getByRole('radio', { name: 'Sector 4' })).toBeChecked();
    await confirm();
    expect(onConfirm).toHaveBeenCalledWith({
      ...PHOTO_SPOT,
      address: 'Strada Reșița 14',
      district: 'Sector 4',
    });
  });

  it('keeps a saved address when the map moves, because nothing better is known', async () => {
    const saved = { ...PHOTO_SPOT, address: 'Intrarea din spate', district: 'Sector 1' };
    await open({ initialPlace: saved });
    await waitFor(() => expect(client.getQueryCache().getAll()[0].state.status).toBe('error'));
    await act(async () => undefined);
    await moveMap(ELSEWHERE);
    await screen.findByText(text.chooseDistrict);
    expect(screen.getByText(saved.address)).toBeOnTheScreen();
  });

  it('forgets the chosen sector when the pin moves or the server answers', async () => {
    await open();
    await screen.findByText(text.chooseDistrict);
    await typeAddress('Strada Reșița 14');
    await fireEvent.press(screen.getByRole('radio', { name: 'Sector 4' }));
    await moveMap(ELSEWHERE);
    await screen.findByText(text.chooseDistrict);
    expect(screen.getByRole('radio', { name: 'Sector 4' })).not.toBeChecked();
    expectBlocked();

    await fireEvent.press(screen.getByRole('radio', { name: 'Sector 4' }));
    jest.mocked(getPlaceAt).mockResolvedValue(other);
    await fireEvent.press(screen.getByText(Localization.actions.retry));
    await waitFor(() => expect(screen.queryByText(text.chooseDistrict)).toBeNull());
    await confirm();
    expect(onConfirm).toHaveBeenCalledWith({
      ...ELSEWHERE,
      address: 'Strada Reșița 14',
      district: 'Sector 2',
    });
  });
});

it('lets the user choose the sector at a border, until the pin moves', async () => {
  const onBorder = { ...answer, nearDistrictBorder: true, nearbyDistricts: ['Sector 2'] };
  jest.mocked(getPlaceAt).mockResolvedValue(onBorder);
  await open();
  await screen.findByText(text.nearBorder);
  expect(screen.getByRole('radio', { name: 'Sector 1' })).toBeChecked();

  await fireEvent.press(screen.getByRole('radio', { name: 'Sector 2' }));
  await confirm();
  expect(onConfirm.mock.lastCall[0].district).toBe('Sector 2');

  await moveMap(ELSEWHERE);
  expect(await screen.findByRole('radio', { name: 'Sector 1' })).toBeChecked();
});

it('asks for the address when the server does not know it', async () => {
  jest.mocked(getPlaceAt).mockResolvedValue({ ...answer, address: null, houseNumber: null });
  await open();
  await screen.findByText(text.unknownAddress);
  expectBlocked();
  await fireEvent.press(screen.getByText(text.unknownAddress));
  expect(screen.getByLabelText(text.searchPlaceholder)).toBeOnTheScreen();
});

it('asks to check the pin when the start is only approximate', async () => {
  await open({ startPosition: { ...PHOTO_SPOT, isPrecise: false } });
  await screen.findByText(answer.address!);
  expect(screen.getByText(text.moveMap)).toBeOnTheScreen();
});

it('opens a saved place ready to confirm, without waiting for the server', async () => {
  jest.mocked(getPlaceAt).mockRejectedValue(new NetworkError());
  const saved = { ...PHOTO_SPOT, address: 'Strada mea 1', district: 'Sector 3' };
  await open({ initialPlace: saved });
  await confirm();
  expect(onConfirm).toHaveBeenCalledWith(saved);

  await waitFor(() => expect(client.getQueryCache().getAll()[0].state.status).toBe('error'));
  await act(async () => undefined);
  expect(screen.queryByText(text.addressFailed)).toBeNull();
});

it('opens the search when nothing says where the problem is, and never sends the city centre', async () => {
  await open({ startPosition: null });
  await stopMap({ latitude: 0, longitude: 0 });
  await stopMap({ latitude: 44.4268, longitude: 26.1025 });
  await fireEvent.press(screen.getByRole('button', { name: Localization.actions.back }));

  expect(screen.getByText(text.moveMap)).toBeOnTheScreen();
  expectBlocked();
  expect(getPlaceAt).not.toHaveBeenCalled();

  await moveMap(ELSEWHERE);
  await screen.findByText(other.address!);
  await confirm();
  expect(onConfirm).toHaveBeenCalled();
});

describe('my location', () => {
  const goToMyLocation = () => fireEvent.press(screen.getByLabelText(text.useMyLocation));

  it('takes the map there and looks up the address once', async () => {
    jest.mocked(getDevicePosition).mockResolvedValue({ ...ELSEWHERE, accuracy: 5 });
    await open();
    await screen.findByText(answer.address!);
    await goToMyLocation();
    await arrive();
    expect(await screen.findByText(other.address!)).toBeOnTheScreen();
    expect(getPlaceAt).toHaveBeenCalledTimes(2);
  });

  it('knows an answer that came while the phone was being located', async () => {
    let answerAt = (_: PlaceAtPoint) => undefined as void;
    let finish = (_: DevicePosition) => undefined as void;
    jest
      .mocked(getPlaceAt)
      .mockImplementationOnce(() => new Promise((resolve) => (answerAt = resolve)));
    jest.mocked(getDevicePosition).mockReturnValue(new Promise((resolve) => (finish = resolve)));
    const written = { ...PHOTO_SPOT, address: 'Intrarea din spate', district: 'Sector 1' };
    await open({ initialPlace: written });
    await goToMyLocation();
    await act(async () => answerAt(answer));
    await screen.findByText(attribution);
    await act(async () => finish({ ...ELSEWHERE, accuracy: 5 }));

    // Not the address of the pin, so it was written by hand.
    await screen.findByText(text.addressAtPin(other.address!));
    expect(screen.getByText('Intrarea din spate')).toBeOnTheScreen();
  });

  it.each([
    ['denied', text.locationDenied],
    ['off', text.locationOff],
    ['unavailable', text.locationFailed],
  ] as const)('explains when it is %s', async (position, message) => {
    jest.mocked(getDevicePosition).mockResolvedValue(position);
    await open();
    await goToMyLocation();
    expect(await screen.findByText(message)).toBeOnTheScreen();
  });

  it('does not move the map away from a place picked meanwhile', async () => {
    let finish = (_: DevicePosition) => undefined as void;
    jest.mocked(getDevicePosition).mockReturnValue(new Promise((resolve) => (finish = resolve)));
    await open();
    await screen.findByText(answer.address!);
    await goToMyLocation();
    await pickSuggestion();
    await act(async () => finish({ ...ELSEWHERE, accuracy: 5 }));

    expect(mockAnimateToRegion).toHaveBeenCalledTimes(1);
    expect(screen.getByText(suggestion.address)).toBeOnTheScreen();
  });
});

describe('the place screen', () => {
  const photo: DraftPhoto = {
    id: 'a',
    fileName: 'a.jpg',
    position: { ...PHOTO_SPOT, accuracy: 5 },
    uploadedUrl: null,
  };
  const withPhotos = (photos: DraftPhoto[], isLoading = false) => {
    mockDraft = { draft: { ...EMPTY_DRAFT, photos }, isLoading, setPlace: jest.fn() };
  };

  it('starts where the photo was taken, keeps the place and goes on', async () => {
    withPhotos([photo]);
    await show(<PlaceScreen />);
    await screen.findByText(answer.address!);
    await confirm();
    expect(mockDraft.setPlace).toHaveBeenCalledWith(expect.objectContaining(PHOTO_SPOT));
    expect(mockRouter.navigate).toHaveBeenCalledWith('/new-issue/details');
  });

  it('goes back to the camera when there are no photos, but only once the draft is loaded', async () => {
    withPhotos([], true);
    const view = await show(<PlaceScreen />);
    expect(mockRedirect).not.toHaveBeenCalled();

    withPhotos([]);
    await view.rerender(
      <QueryClientProvider client={client}>
        <PlaceScreen />
      </QueryClientProvider>,
    );
    expect(mockRedirect).toHaveBeenCalledWith('/new-issue');
  });
});

it('tells someone who uses a screen reader on an iPhone what is wrong', async () => {
  const announce = jest
    .spyOn(AccessibilityInfo, 'announceForAccessibility')
    .mockImplementation(() => undefined);
  const outside = { ...answer, inServiceArea: false, district: null, address: null };
  jest.mocked(getPlaceAt).mockImplementation(async ({ latitude }) => {
    if (latitude > 44.44) return outside;
    throw new NetworkError();
  });
  jest.mocked(getDevicePosition).mockResolvedValue('denied');
  await open();
  await screen.findByText(text.addressFailed);
  await fireEvent.press(screen.getByRole('button', { name: text.useMyLocation }));
  await screen.findByText(text.locationDenied);
  await moveMap(ELSEWHERE);
  await screen.findByText(text.outsideArea);
  expect(announce.mock.calls.map(([note]) => note)).toEqual([
    text.addressFailed,
    text.locationDenied,
    text.outsideArea,
  ]);
});
