import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import * as ImagePicker from 'expo-image-picker';
import { router, Stack } from 'expo-router';
import { Tabs } from 'expo-router/js-tabs';
import {
  Alert,
  AppState,
  BackHandler,
  Linking,
  StyleSheet,
  Text,
  type AlertButton,
} from 'react-native';

import NewIssueLayout from '@/app/new-issue/_layout';
import CameraScreen from '@/app/new-issue/index';
import SuccessScreen from '@/app/new-issue/success';
import { THUMBNAIL_SIZE } from '@/components/new-issue/photo-strip';
import { Localization } from '@/constants/localization';
import { ISSUE_DRAFT_KEY } from '@/constants/storage-keys';
import { MAX_ISSUE_PHOTOS } from '@/constants/validation';
import { autofillFromPhotos } from '@/services/autofill';
import { EMPTY_DRAFT, parseDraft, serializeDraft, type DraftPhoto } from '@/store/issue-draft';
import { setAiConsent } from '@/utils/ai-consent';
import { getDevicePosition } from '@/utils/device-position';
import { saveDraftPhoto } from '@/utils/draft-photos';

const mockCamera = {
  isAllowed: true,
  isSlow: false,
  takePictureAsync: jest.fn(),
  /** Of the live view. Null while there is none. */
  props: null as null | {
    enableTorch: boolean;
    onCameraReady: () => void;
    onMountError: (error: { message: string }) => void;
  },
};
jest.mock('expo-camera', () => {
  const { useCallback, useEffect, useImperativeHandle, useState } = jest.requireActual('react');
  return {
    useCameraPermissions: () => {
      const [permission, setPermission] = useState(null);
      const read = useCallback(async () => setPermission({ granted: mockCamera.isAllowed }), []);
      useEffect(() => void read(), [read]);
      return [permission, read, read];
    },
    CameraView: function MockCameraView(props: any) {
      useImperativeHandle(props.ref, () => ({ takePictureAsync: mockCamera.takePictureAsync }));
      useEffect(() => {
        mockCamera.props = props;
        return () => void (mockCamera.props = null);
      });
      const { onCameraReady } = props;
      useEffect(() => {
        if (!mockCamera.isSlow) onCameraReady();
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, []);
      return null;
    },
  };
});
const mockIpad = { isIpad: false, isWindowed: false };
jest.mock('@/hooks/use-is-windowed-ipad', () => ({
  isIpad: () => mockIpad.isIpad,
  useIsWindowedIpad: () => mockIpad.isWindowed,
}));
jest.mock('expo-image-picker', () => ({
  launchImageLibraryAsync: jest.fn(),
  requestMediaLibraryPermissionsAsync: jest.fn(),
}));
jest.mock('@/utils/device-position', () => ({
  ...jest.requireActual('@/utils/device-position'),
  getDevicePosition: jest.fn(),
}));
jest.mock('@/utils/draft-photos', () => ({
  saveDraftPhoto: jest.fn(),
  deleteDraftPhoto: jest.fn(),
  getDraftPhotoUri: (photo: { fileName: string }) => `file://${photo.fileName}`,
  readPhotoForAi: async (photo: { id: string }) => `base64-${photo.id}`,
}));
jest.mock('@/utils/photo-upload', () => ({ uploadToStorage: jest.fn(), deleteFromStorage: jest.fn() }));
jest.mock('@/services/autofill', () => ({ autofillFromPhotos: jest.fn() }));
jest.mock('@/store/auth-context', () => ({ useAuth: () => ({ user: { id: 'ana' }, loading: false }) }));

const text = Localization.newIssue;
const KEY = `${ISSUE_DRAFT_KEY}/ana`;
const alert = jest.spyOn(Alert, 'alert');
const HERE = { latitude: 44.43, longitude: 26.1, accuracy: 8 };
const THERE = { latitude: 44.44, longitude: 26.11, accuracy: 8 };

/** The app around the flow. The screens after the camera are empty. */
const app = {
  _layout: {
    unstable_settings: { anchor: '(tabs)' },
    default: () => (
      <Stack>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="new-issue" options={{ presentation: 'fullScreenModal' }} />
      </Stack>
    ),
  },
  '(tabs)/_layout': () => (
    <Tabs>
      <Tabs.Screen name="index" />
      <Tabs.Screen name="my-issues" />
      <Tabs.Screen name="profile" />
    </Tabs>
  ),
  '(tabs)/index': () => null,
  '(tabs)/my-issues': () => null,
  '(tabs)/profile': () => null,
  'new-issue/_layout': NewIssueLayout,
  'new-issue/index': CameraScreen,
  'new-issue/place': () => <Text>place</Text>,
  'new-issue/details': () => null,
  'new-issue/authorities': () => null,
  'new-issue/success': SuccessScreen,
};
const pathname = () => (screen as unknown as { getPathname: () => string }).getPathname();

/** Opens the flow from the profile tab, with photos of an earlier visit if given. */
async function open(savedPhotoIds: string[] = []) {
  if (savedPhotoIds.length > 0) {
    const photos = savedPhotoIds.map(newPhoto);
    await AsyncStorage.setItem(KEY, serializeDraft({ ...EMPTY_DRAFT, photos }));
  }
  await renderRouter(app as never, { initialUrl: '/profile' });
  await act(() => router.push('/new-issue'));
}

const pass = (ms: number) => act(() => jest.advanceTimersByTimeAsync(ms));
const press = (label: string) => fireEvent.press(screen.getByLabelText(label));
const button = (label: string) => screen.getByLabelText(label);
/** Takes a photo as soon as the camera is ready for it. */
async function shoot() {
  await waitFor(() => expect(button(text.takePhoto)).toBeEnabled());
  await press(text.takePhoto);
}
const waitForPhotos = (count: number) => screen.findByLabelText(text.deletePhoto(count));
const alertButton = (label: string) =>
  (alert.mock.lastCall?.[2] as AlertButton[]).find((choice) => choice.text === label);
const answer = (label: string) => act(async () => alertButton(label)?.onPress?.());

const readDraftPhotos = async () => {
  await pass(1000);
  return parseDraft(await AsyncStorage.getItem(KEY))?.photos ?? [];
};
/** Where the photos were taken. */
const savedPositions = async () => (await readDraftPhotos()).map((photo) => photo.position);
const keptPhotoIds = async () => (await readDraftPhotos()).map((photo) => photo.id);
const newPhoto = (id: string): DraftPhoto => ({
  id,
  fileName: `${id}.jpg`,
  position: null,
  uploadedUrl: null,
});

/** A promise to settle by hand. */
function defer<T>() {
  let resolve: (value: T) => void = () => undefined;
  let reject: (error: Error) => void = () => undefined;
  const promise = new Promise<T>((onResolve, onReject) => {
    resolve = onResolve;
    reject = onReject;
  });
  return { promise, resolve, reject };
}

let backHandlers: Parameters<typeof BackHandler.addEventListener>[1][] = [];
const pressBack = () => act(async () => void backHandlers.at(-1)?.({} as never));
const returnToApp = () =>
  act(async () => {
    jest.mocked(AppState.addEventListener).mock.calls.forEach(([, listener]) => listener('active'));
  });

beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
  alert.mockImplementation(() => undefined);
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  jest.spyOn(Linking, 'openSettings').mockResolvedValue(undefined);
  backHandlers = [];
  jest.spyOn(BackHandler, 'addEventListener').mockImplementation((_, handler) => {
    backHandlers.push(handler);
    return { remove: () => void (backHandlers = backHandlers.filter((other) => other !== handler)) };
  });

  mockCamera.isAllowed = true;
  mockCamera.isSlow = false;
  Object.assign(mockIpad, { isIpad: false, isWindowed: false });
  let shots = 0;
  mockCamera.takePictureAsync.mockImplementation(async () => ({ uri: `file://shot-${++shots}`, width: 4032 }));
  jest.mocked(getDevicePosition).mockResolvedValue(HERE);
  jest.mocked(autofillFromPhotos).mockReturnValue(new Promise(() => undefined));
  let saves = 0;
  jest.mocked(saveDraftPhoto).mockImplementation(async () => newPhoto(`new-${++saves}`));
});

it('takes a returning user from two photos to the map without a question', async () => {
  await setAiConsent('ana', true);
  await open();
  expect(button(text.done)).toBeDisabled();
  await shoot();
  await shoot();
  await waitForPhotos(2);
  expect(button(text.done)).toHaveTextContent('Gata (2)');

  await press(text.done);
  await waitFor(() => expect(pathname()).toBe('/new-issue/place'));
  expect(alert).not.toHaveBeenCalled();
  expect(autofillFromPhotos).toHaveBeenCalledWith(['base64-new-1', 'base64-new-2'], expect.anything());
});

describe('shooting', () => {
  it('goes on while the photos before are being saved', async () => {
    const saving = defer<never>();
    jest.mocked(saveDraftPhoto).mockReturnValue(saving.promise);
    await open();
    await shoot();
    expect(screen.getByLabelText(text.photo(1))).toBeBusy();
    await shoot();
    expect(screen.getByLabelText(text.photo(2))).toBeBusy();
    expect(mockCamera.takePictureAsync).toHaveBeenCalledTimes(2);
  });

  it('keeps the order in which the photos were taken', async () => {
    await setAiConsent('ana', true);
    const first = defer<DraftPhoto>();
    jest.mocked(saveDraftPhoto).mockReturnValueOnce(first.promise);
    await open();
    await shoot();
    await shoot();
    await press(text.done);
    await act(async () => first.resolve(newPhoto('first')));
    await waitFor(() => expect(autofillFromPhotos).toHaveBeenCalled());
    expect(jest.mocked(autofillFromPhotos).mock.calls[0][0]).toEqual(['base64-first', 'base64-new-1']);
  });

  it('starts only when the camera is ready', async () => {
    mockCamera.isSlow = true;
    await open();
    await waitFor(() => expect(mockCamera.props).not.toBeNull());
    expect(button(text.takePhoto)).toBeDisabled();
    await act(async () => mockCamera.props?.onCameraReady());
    expect(button(text.takePhoto)).toBeEnabled();

    await act(() => router.push('/new-issue/place'));
    await act(() => router.back());
    expect(button(text.takePhoto)).toBeDisabled();
  });

  it('never starts a photo before the camera has finished the last one', async () => {
    const shot = defer<{ uri: string; width: number }>();
    mockCamera.takePictureAsync.mockReturnValueOnce(shot.promise);
    await open();
    await shoot();
    expect(screen.getByLabelText(text.photo(1))).toBeBusy();
    await press(text.takePhoto);
    expect(mockCamera.takePictureAsync).toHaveBeenCalledTimes(1);

    await act(async () => shot.resolve({ uri: 'file://slow', width: 100 }));
    await shoot();
    await waitForPhotos(2);
  });

  it.each([
    ['fails', () => Promise.reject(new Error('camera error'))],
    ['never answers', () => new Promise(() => undefined)],
  ])('works again after a shot that %s', async (_, takePicture) => {
    mockCamera.takePictureAsync.mockImplementationOnce(takePicture);
    await open();
    await shoot();
    await pass(11_000);
    expect(alert).toHaveBeenCalledWith(text.photoFailed);
    expect(screen.queryByLabelText(text.photo(1))).toBeNull();

    await shoot();
    await waitForPhotos(1);
  });

  it('stops at the limit, until a photo is deleted', async () => {
    await open(Array.from({ length: MAX_ISSUE_PHOTOS - 1 }, (_, index) => `old-${index}`));
    await shoot();
    await waitForPhotos(MAX_ISSUE_PHOTOS);
    expect(screen.getByText(text.photoLimit(MAX_ISSUE_PHOTOS))).toBeTruthy();
    expect(button(text.takePhoto)).toBeDisabled();
    expect(button(text.gallery)).toBeDisabled();

    await press(text.deletePhoto(1));
    expect(button(text.takePhoto)).toBeEnabled();
    expect(button(text.gallery)).toBeEnabled();
  });

  it('has no torch on an iPad, and says that the camera needs the full screen', async () => {
    mockIpad.isIpad = true;
    await open();
    await waitFor(() => expect(button(text.takePhoto)).toBeEnabled());
    expect(screen.queryByLabelText(text.torchOn)).toBeNull();
    expect(screen.queryByText(text.cameraWindowed)).toBeNull();

    mockIpad.isWindowed = true;
    await shoot();
    expect(await screen.findByText(text.cameraWindowed)).toBeTruthy();
  });

  it('switches the torch on and off', async () => {
    await open();
    await waitFor(() => expect(mockCamera.props?.enableTorch).toBe(false));
    await press(text.torchOn);
    expect(mockCamera.props?.enableTorch).toBe(true);
    await press(text.torchOff);
    expect(mockCamera.props?.enableTorch).toBe(false);
  });
});

describe('the place of a photo', () => {
  it('is asked for with the camera and also reaches a photo taken before the answer', async () => {
    const position = defer<typeof HERE>();
    jest.mocked(getDevicePosition).mockReturnValue(position.promise);
    await open();
    await waitFor(() => expect(getDevicePosition).toHaveBeenCalledTimes(1));
    await shoot();
    await waitForPhotos(1); // it is safe already
    await pass(2000);
    await act(async () => position.resolve(HERE));

    expect(await savedPositions()).toEqual([HERE]);
    expect(getDevicePosition).toHaveBeenCalledTimes(1);
  });

  it('is looked up again for a photo taken much later', async () => {
    await open();
    await shoot();
    jest.mocked(getDevicePosition).mockResolvedValue(THERE);
    await shoot();
    await pass(60_000);
    await shoot();
    await waitForPhotos(3);
    expect(await savedPositions()).toEqual([HERE, HERE, THERE]);
  });

  it('is left out when the phone does not find it in time', async () => {
    jest.mocked(getDevicePosition).mockReturnValue(new Promise(() => undefined));
    await open();
    await shoot();
    await waitForPhotos(1);
    await press(text.done);
    await answer(Localization.aiConsent.decline);
    expect(pathname()).toBe('/new-issue');

    await pass(6000);
    expect(pathname()).toBe('/new-issue/place');
    expect(await savedPositions()).toEqual([null]);
  });

  it.each(['denied', 'off'] as const)('is not asked for again when it is %s', async (problem) => {
    jest.mocked(getDevicePosition).mockResolvedValue(problem);
    await open();
    await shoot();
    await pass(60_000);
    await shoot();
    await waitForPhotos(2);
    expect(getDevicePosition).toHaveBeenCalledTimes(1);
    expect(await savedPositions()).toEqual([null, null]);
  });

  it('is tried again for the next photo when it was not found', async () => {
    jest.mocked(getDevicePosition).mockResolvedValueOnce('unavailable');
    await open();
    await waitFor(() => expect(button(text.takePhoto)).toBeEnabled());
    await shoot();
    await waitForPhotos(1);
    expect(getDevicePosition).toHaveBeenCalledTimes(2);
    expect(await savedPositions()).toEqual([HERE]);
  });

  it('is not asked for while the camera is refused', async () => {
    mockCamera.isAllowed = false;
    await open();
    await screen.findByText(text.cameraDenied);
    expect(getDevicePosition).not.toHaveBeenCalled();
  });
});

it('deletes a photo from its corner only, not from its middle', async () => {
  await open(['old']);
  const target = StyleSheet.flatten((await waitForPhotos(1)).props.style);
  expect(target).toMatchObject({ width: 44, height: 44, top: 0, right: 0 });
  // The corner sticks out by this much, into the space before the next photo.
  const tile = StyleSheet.flatten(screen.getByLabelText(text.photo(1)).parent?.props.style);
  expect(target.width - tile.paddingRight).toBeLessThanOrEqual(THUMBNAIL_SIZE / 2);
  expect(target.height - tile.paddingTop).toBeLessThanOrEqual(THUMBNAIL_SIZE / 2);
});

describe('the gallery', () => {
  it('adds the chosen photos with their own place, not the place of the phone', async () => {
    jest.mocked(ImagePicker.launchImageLibraryAsync).mockResolvedValue({
      canceled: false,
      assets: [
        { uri: 'file://park', width: 100, height: 100, exif: { GPSLatitude: 44.5, GPSLongitude: 26.2 } },
        { uri: 'file://unknown', width: 100, height: 100, exif: {} },
      ],
    });
    await open(['old']);
    await waitForPhotos(1);
    await press(text.gallery);
    await waitForPhotos(3);

    expect(await savedPositions()).toEqual([
      null, // the photo from before
      { latitude: 44.5, longitude: 26.2, accuracy: null },
      null,
    ]);
    expect(ImagePicker.launchImageLibraryAsync).toHaveBeenCalledWith(
      expect.objectContaining({ selectionLimit: MAX_ISSUE_PHOTOS - 1, exif: true }),
    );
    expect(ImagePicker.requestMediaLibraryPermissionsAsync).not.toHaveBeenCalled();
  });

  it('says so when a photo cannot be read', async () => {
    jest.mocked(ImagePicker.launchImageLibraryAsync).mockRejectedValue(new Error('not in iCloud'));
    await open();
    await waitFor(() => expect(button(text.gallery)).toBeEnabled());
    await press(text.gallery);
    expect(alert).toHaveBeenCalledWith(text.photoFailed);
    expect(button(text.gallery)).toBeEnabled();
  });
});

describe('Gata', () => {
  it.each([Localization.aiConsent.accept, Localization.aiConsent.decline])(
    'opens the map after the question about AI is answered: %s',
    async (choice) => {
      await open();
      await shoot();
      await waitForPhotos(1);
      await press(text.done);
      await pass(1000);
      expect(alert).toHaveBeenCalledWith(Localization.aiConsent.title, expect.anything(), expect.anything(), expect.anything());
      expect(pathname()).toBe('/new-issue');

      await answer(choice);
      await waitFor(() => expect(pathname()).toBe('/new-issue/place'));
    },
  );

  it('waits for photos and places, while the AI starts as soon as it can', async () => {
    await setAiConsent('ana', true);
    const saving = defer<DraftPhoto>();
    const position = defer<typeof HERE>();
    jest.mocked(saveDraftPhoto).mockReturnValue(saving.promise);
    jest.mocked(getDevicePosition).mockReturnValue(position.promise);
    await open();
    await shoot();
    await press(text.done);
    expect(button(text.done)).toBeBusy();
    expect(button(text.takePhoto)).toBeDisabled();
    expect(autofillFromPhotos).not.toHaveBeenCalled();

    await act(async () => saving.resolve(newPhoto('slow')));
    await waitFor(() =>
      expect(autofillFromPhotos).toHaveBeenCalledWith(['base64-slow'], expect.anything()),
    );
    expect(pathname()).toBe('/new-issue');

    await act(async () => position.resolve(HERE));
    await waitFor(() => expect(pathname()).toBe('/new-issue/place'));
    expect(await savedPositions()).toEqual([HERE]);
  });

  it('stays here when the only photo could not be saved', async () => {
    const saving = defer<never>();
    jest.mocked(saveDraftPhoto).mockReturnValue(saving.promise);
    await open();
    await shoot();
    await press(text.done);
    await act(async () => saving.reject(new Error('disk full')));
    expect(alert).toHaveBeenCalledWith(text.photoFailed);
    expect(pathname()).toBe('/new-issue');
    expect(button(text.takePhoto)).toBeEnabled();
  });

  it('stays here when the only photo is deleted while its place is awaited', async () => {
    await setAiConsent('ana', true);
    const position = defer<typeof HERE>();
    jest.mocked(getDevicePosition).mockReturnValue(position.promise);
    await open();
    await shoot();
    await waitForPhotos(1);
    await press(text.done);
    await press(text.deletePhoto(1));
    await act(async () => position.resolve(HERE));

    await waitFor(() => expect(button(text.takePhoto)).toBeEnabled());
    expect(pathname()).toBe('/new-issue');
  });

  it('reads the photos again after coming back for one more', async () => {
    await setAiConsent('ana', true);
    await open();
    await shoot();
    await press(text.done);
    await waitFor(() => expect(pathname()).toBe('/new-issue/place'));
    expect(mockCamera.props).toBeNull(); // one live view at a time

    await act(() => router.back());
    await shoot();
    await waitForPhotos(2);
    await press(text.done);
    await waitFor(() => expect(pathname()).toBe('/new-issue/place'));
    expect(autofillFromPhotos).toHaveBeenCalledTimes(2);
  });
});

describe('closing', () => {
  it.each([['button', () => press(Localization.actions.close)], ['Android back', pressBack]])(
    'without photos asks nothing: %s',
    async (_, close) => {
      await open();
      await close();
      expect(alert).not.toHaveBeenCalled();
      await waitFor(() => expect(pathname()).toBe('/profile'));
    },
  );

  it.each([
    ['keeps', text.keepDraft, ['new-1']],
    ['deletes', text.deleteDraft, []],
  ])('with a photo %s the draft', async (_, choice, kept) => {
    await open();
    await shoot();
    await waitForPhotos(1);
    await pressBack();
    expect(pathname()).toBe('/new-issue');
    await answer(choice);
    await waitFor(() => expect(pathname()).toBe('/profile'));
    expect(await keptPhotoIds()).toEqual(kept);
  });

  it('can be called off, also on an iPhone', async () => {
    await open();
    await shoot();
    await waitForPhotos(1);
    await press(Localization.actions.close);
    expect(alertButton(Localization.actions.cancel)?.style).toBe('cancel');
    await answer(Localization.actions.cancel);
    await pass(1000);
    expect(pathname()).toBe('/new-issue');
    await shoot();
    await waitForPhotos(2);
  });

  it('keeps a photo that was still being saved, without waiting for its place', async () => {
    const saving = defer<DraftPhoto>();
    jest.mocked(saveDraftPhoto).mockReturnValue(saving.promise);
    jest.mocked(getDevicePosition).mockReturnValue(new Promise(() => undefined));
    await open();
    await shoot();
    await press(Localization.actions.close);
    await answer(text.keepDraft);
    expect(pathname()).toBe('/new-issue');
    await act(async () => saving.resolve(newPhoto('slow')));
    await waitFor(() => expect(pathname()).toBe('/profile'), { timeout: 1000 });
    expect(await keptPhotoIds()).toEqual(['slow']);
  });

  it('works when the photo is saved while the question is open', async () => {
    const saving = defer<DraftPhoto>();
    jest.mocked(saveDraftPhoto).mockReturnValue(saving.promise);
    await open();
    await shoot();
    await press(Localization.actions.close);
    await act(async () => saving.resolve(newPhoto('new-1')));
    await waitForPhotos(1);
    await answer(text.keepDraft);
    await waitFor(() => expect(pathname()).toBe('/profile'));
    expect(await keptPhotoIds()).toEqual(['new-1']);
  });
});

describe('a draft from an earlier visit', () => {
  it('is announced without a dialog and can be replaced', async () => {
    await open(['old']);
    expect(await screen.findByText(text.draftFound)).toBeTruthy();
    expect(alert).not.toHaveBeenCalled();

    await press(text.startOver);
    await waitForPhotos(1);
    await answer(text.startOver);
    expect(screen.queryByLabelText(text.photo(1))).toBeNull();
    expect(screen.queryByText(text.draftFound)).toBeNull();
    expect(await keptPhotoIds()).toEqual([]);
  });

  it('is not announced once the user goes on with it, nor for a new report', async () => {
    await open(['old']);
    await shoot();
    await waitForPhotos(2);
    expect(screen.queryByText(text.draftFound)).toBeNull();
    await screen.unmount();

    await AsyncStorage.clear();
    await open();
    await shoot();
    await waitForPhotos(1);
    expect(screen.queryByText(text.draftFound)).toBeNull();
  });
});

describe('without a camera', () => {
  it('starts as soon as the camera is allowed in Settings', async () => {
    mockCamera.isAllowed = false;
    await open();
    await screen.findByText(text.cameraDenied);
    expect(button(text.takePhoto)).toBeDisabled();
    expect(button(text.gallery)).toBeEnabled();
    await press(text.openSettings);
    expect(Linking.openSettings).toHaveBeenCalled();

    mockCamera.isAllowed = true;
    await returnToApp();
    await shoot();
    await waitForPhotos(1);
    expect(screen.queryByText(text.cameraDenied)).toBeNull();
  });

  it('explains a camera that does not start and tries again', async () => {
    await open();
    await waitFor(() => expect(mockCamera.props).not.toBeNull());
    await act(async () => mockCamera.props?.onMountError({ message: 'in use' }));
    expect(screen.getByText(text.cameraFailed)).toBeTruthy();
    expect(button(text.takePhoto)).toBeDisabled();
    expect(button(text.gallery)).toBeEnabled();

    mockCamera.isSlow = true;
    await press(Localization.actions.retry);
    expect(button(text.takePhoto)).toBeDisabled();
    await act(async () => mockCamera.props?.onCameraReady());
    await shoot();
    await waitForPhotos(1);
  });
});

describe('after sending', () => {
  beforeEach(async () => {
    await open();
    await act(() => router.push('/new-issue/details'));
    await act(() => router.replace('/new-issue/success'));
    expect(screen.getByText(text.sentTitle)).toBeTruthy();
  });

  it.each([
    ['the button to my issues', () => press(text.viewMyIssues), '/my-issues'],
    ['closing', () => press(Localization.actions.close), '/profile'],
    ['Android back', pressBack, '/profile'],
  ])('%s leaves the whole flow', async (_, leave, destination) => {
    await leave();
    await waitFor(() => expect(pathname()).toBe(destination));
    expect(screen.queryByText(text.sentTitle)).toBeNull();
    expect(screen.queryByLabelText(text.takePhoto, { includeHiddenElements: true })).toBeNull();
  });
});
