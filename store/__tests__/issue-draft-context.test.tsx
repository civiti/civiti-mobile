import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { Alert, type AlertButton } from 'react-native';
import type { PropsWithChildren } from 'react';

import { Localization } from '@/constants/localization';
import { MAX_ISSUE_PHOTOS } from '@/constants/validation';
import { ApiError, NetworkError } from '@/services/errors';
import { autofillFromPhotos } from '@/services/autofill';
import { setAiConsent } from '@/utils/ai-consent';
import { deleteDraftPhoto, saveDraftPhoto } from '@/utils/draft-photos';
import { deleteFromStorage, uploadToStorage } from '@/utils/photo-upload';

import { EMPTY_DRAFT, parseDraft, serializeDraft, type DraftPhoto } from '../issue-draft';
import { deleteSavedDraft, IssueDraftProvider, useIssueDraft } from '../issue-draft-context';

jest.mock('@/services/autofill', () => ({ autofillFromPhotos: jest.fn() }));
jest.mock('@/utils/photo-upload', () => ({
  uploadToStorage: jest.fn(),
  deleteFromStorage: jest.fn(),
}));
jest.mock('@/utils/draft-photos', () => ({
  saveDraftPhoto: jest.fn(),
  deleteDraftPhoto: jest.fn(),
  getDraftPhotoUri: (photo: { fileName: string }) => `file://${photo.fileName}`,
  readPhotoForAi: async (photo: { id: string }) => `base64-${photo.id}`,
}));

const KEY = '@civiti/issue_draft/ana';
const text = Localization.aiConsent;
const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
const response = {
  isCivicIssue: true,
  problemType: 'pothole',
  category: 'Infrastructure',
  urgency: 'High',
  title: 'Groapă în carosabil',
  description: 'O groapă mare.',
  desiredOutcome: null,
  communityImpact: null,
  confidence: {},
  privacy: { facesVisible: false, licensePlatesVisible: false, photoIndexes: [] },
  usedFallback: false,
  warning: null,
} as never;

const SHOT = { uri: 'file://shot', width: 4032 };
const HERE = { latitude: 44.43, longitude: 26.1, accuracy: 8 };
const newPhoto = (id: string): DraftPhoto => ({
  id,
  fileName: `${id}.jpg`,
  position: null,
  uploadedUrl: null,
});

const wrapper = ({ children }: PropsWithChildren) => (
  <IssueDraftProvider userId="ana">{children}</IssueDraftProvider>
);

async function open(photoIds: string[] = []) {
  if (photoIds.length > 0) {
    await AsyncStorage.setItem(KEY, serializeDraft({ ...EMPTY_DRAFT, photos: photoIds.map(newPhoto) }));
  }
  const view = await renderHook(() => useIssueDraft(), { wrapper });
  await waitFor(() => expect(view.result.current.isLoading).toBe(false));
  return view;
}

async function answer(label: string) {
  await waitFor(() => expect(alert).toHaveBeenCalled());
  const buttons = alert.mock.lastCall?.[2] as AlertButton[];
  await act(async () => buttons.find((b) => b.text === label)?.onPress?.());
}

beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  jest.mocked(autofillFromPhotos).mockResolvedValue(response);
  jest.mocked(uploadToStorage).mockImplementation(async (uri) => `https://storage/${uri}`);
  let count = 0;
  jest.mocked(saveDraftPhoto).mockImplementation(async () => newPhoto(`new-${++count}`));
});

it('keeps the draft when the flow is closed right after a photo', async () => {
  const { result, unmount } = await open();
  await act(async () => {
    const added = await result.current.addPhoto(SHOT);
    result.current.setPhotoPosition(added?.id ?? '', HERE);
  });
  await unmount();

  const { result: reopened } = await open();
  expect(reopened.current.draft.photos).toEqual([{ ...newPhoto('new-1'), position: HERE }]);
});

it('keeps a saved draft that could not be read, until there is a new one', async () => {
  const stored = serializeDraft({ ...EMPTY_DRAFT, photos: [newPhoto('a')] });
  await AsyncStorage.setItem(KEY, stored);
  jest.mocked(AsyncStorage.getItem).mockRejectedValueOnce(new Error('disk'));
  const { result, unmount } = await open();
  expect(result.current.draft).toEqual(EMPTY_DRAFT);
  const waitForSave = () => act(() => new Promise((resolve) => setTimeout(resolve, 600)));
  await waitForSave();
  await unmount();
  expect(await AsyncStorage.getItem(KEY)).toBe(stored);

  jest.mocked(AsyncStorage.getItem).mockRejectedValueOnce(new Error('disk'));
  const { result: again, unmount: close } = await open();
  await act(() => again.current.addPhoto(SHOT));
  await waitForSave();
  await act(async () => again.current.discard());
  await close();
  expect(await AsyncStorage.getItem(KEY)).toBeNull();
});

describe('a deleted photo', () => {
  const saved = async () =>
    parseDraft(await AsyncStorage.getItem(KEY))?.photos.map((photo) => photo.id);

  it('is gone from the saved draft at once, in case the app is closed', async () => {
    const { result } = await open(['a', 'b']);
    await act(async () => result.current.removePhoto(result.current.draft.photos[0]));
    expect(await saved()).toEqual(['b']);
    await act(async () => result.current.discard());
    expect(await saved()).toBeUndefined();
  });

  it('does not come back as a text of the AI that was still reading it', async () => {
    await setAiConsent('ana', true);
    let finish: (value: typeof response) => void = () => undefined;
    jest.mocked(autofillFromPhotos).mockReturnValue(new Promise((resolve) => (finish = resolve)));
    const { result } = await open(['a']);
    await act(async () => result.current.autofill());
    await waitFor(() => expect(autofillFromPhotos).toHaveBeenCalled());
    await act(async () => result.current.removePhoto(result.current.draft.photos[0]));
    expect(result.current.isAutofilling).toBe(false);
    await act(() => result.current.addPhoto(SHOT));
    await act(async () => finish(response));
    expect(result.current.draft).toMatchObject({ autofill: null, fields: EMPTY_DRAFT.fields });
  });
});

describe('the draft of a deleted account', () => {
  it('goes with its photos', async () => {
    await AsyncStorage.setItem(
      KEY,
      serializeDraft({ ...EMPTY_DRAFT, photos: [newPhoto('a'), newPhoto('b')] }),
    );
    await deleteSavedDraft('ana');
    expect(jest.mocked(deleteDraftPhoto).mock.calls.map(([photo]) => photo.id)).toEqual(['a', 'b']);
    expect(await AsyncStorage.getItem(KEY)).toBeNull();
  });

  it('goes from storage too, except for photos a report may have', async () => {
    const photos = [
      newPhoto('a'),
      { ...newPhoto('b'), uploadedUrl: 'https://storage/b' },
      { ...newPhoto('c'), uploadedUrl: 'https://storage/c', isSent: true },
    ];
    await AsyncStorage.setItem(KEY, serializeDraft({ ...EMPTY_DRAFT, photos }));
    // Signing out comes next and must wait for this, but not forever.
    jest.useFakeTimers();
    jest.mocked(deleteFromStorage).mockReturnValueOnce(new Promise(() => undefined));
    const onDone = jest.fn();
    void deleteSavedDraft('ana').then(onDone);
    await jest.advanceTimersByTimeAsync(4000);
    expect(jest.mocked(deleteFromStorage).mock.calls).toEqual([['https://storage/b']]);
    expect(onDone).not.toHaveBeenCalled();
    await jest.advanceTimersByTimeAsync(2000);
    expect(onDone).toHaveBeenCalled();
    jest.useRealTimers();
  });

  it('never stands in the way when it can not be read', async () => {
    jest.mocked(AsyncStorage.getItem).mockRejectedValueOnce(new Error('disk'));
    await expect(deleteSavedDraft('ana')).resolves.toBeUndefined();
  });
});

it('never holds more photos than a report can have', async () => {
  const { result } = await open();
  await act(async () => {
    await Promise.all(Array.from({ length: MAX_ISSUE_PHOTOS + 1 }, () => result.current.addPhoto(SHOT)));
  });
  expect(result.current.draft.photos).toHaveLength(MAX_ISSUE_PHOTOS);
  expect(deleteDraftPhoto).toHaveBeenCalledTimes(1);
});

it('leaves no file behind when the flow is closed before a photo is saved', async () => {
  let finish: (photo: DraftPhoto) => void = () => undefined;
  jest.mocked(saveDraftPhoto).mockReturnValue(new Promise((resolve) => (finish = resolve)));
  const { result, unmount } = await open();
  const adding = result.current.addPhoto(SHOT);
  await unmount();
  finish(newPhoto('late'));

  expect(await adding).toBeNull();
  expect(deleteDraftPhoto).toHaveBeenCalledWith(newPhoto('late'));
});

it('does not run the effects that use its actions after every change', async () => {
  const { result } = await open(['a']);
  const { editFields, suggestAuthorities, editAuthorities, setPlace } = result.current;
  await act(async () => editFields({ title: 'Groapă' }));
  expect(result.current).toMatchObject({ editFields, suggestAuthorities, editAuthorities, setPlace });
});

describe('autofill', () => {
  it('sends no photo before the person agrees, and remembers a no', async () => {
    const { result } = await open(['a']);
    await act(async () => void result.current.autofill());
    await answer(text.decline);
    expect(autofillFromPhotos).not.toHaveBeenCalled();

    alert.mockClear();
    await act(() => result.current.autofill());
    expect(alert).not.toHaveBeenCalled();

    await act(async () => void result.current.autofill({ isRequested: true }));
    await answer(text.accept);
    await waitFor(() => expect(result.current.draft.fields.title).toBe('Groapă în carosabil'));
  });

  it('sends the first four photos, once', async () => {
    await setAiConsent('ana', true);
    const { result } = await open(['a', 'b', 'c', 'd', 'e']);
    await act(() => result.current.autofill());
    await act(() => result.current.autofill());

    expect(autofillFromPhotos).toHaveBeenCalledTimes(1);
    expect(jest.mocked(autofillFromPhotos).mock.calls[0][0]).toEqual(
      ['a', 'b', 'c', 'd'].map((id) => `base64-${id}`),
    );
  });

  it('reads the photos again after they changed', async () => {
    await setAiConsent('ana', true);
    const { result } = await open(['a']);
    await act(() => result.current.autofill());
    // In one go, as the camera does: nothing is rendered in between.
    await act(async () => {
      await result.current.addPhoto(SHOT);
      await result.current.autofill();
    });
    expect(jest.mocked(autofillFromPhotos).mock.calls.map(([images]) => images)).toEqual([
      ['base64-a'],
      ['base64-a', 'base64-new-1'],
    ]);
  });

  it('lets the user go on while the photos are being read', async () => {
    await setAiConsent('ana', true);
    jest.mocked(autofillFromPhotos).mockReturnValue(new Promise(() => undefined));
    const { result } = await open(['a']);
    await act(() => result.current.autofill());
    expect(result.current.isAutofilling).toBe(true);
  });

  it('leaves alone a user who chose to write, also after coming back', async () => {
    await setAiConsent('ana', true);
    let finish: (value: never) => void = () => undefined;
    jest.mocked(autofillFromPhotos).mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
    const { result, unmount } = await open(['a']);
    await act(() => result.current.autofill());
    await act(async () => result.current.stopAutofill());
    expect(result.current.isAutofilling).toBe(false);
    await act(async () => finish(response));
    expect(result.current.draft.fields.title).toBe('');
    await unmount();

    const { result: reopened } = await open();
    await act(() => reopened.current.autofill());
    expect(autofillFromPhotos).toHaveBeenCalledTimes(1);
    await act(() => reopened.current.autofill({ isRequested: true }));
    await waitFor(() => expect(reopened.current.draft.fields.title).toBe('Groapă în carosabil'));
  });

  it.each([
    [new NetworkError(), Localization.newIssue.autofillFailed],
    [new ApiError(429, 'Too many'), Localization.newIssue.autofillLimit],
  ])('leaves the form open when it fails: %s', async (error, warning) => {
    await setAiConsent('ana', true);
    jest.mocked(autofillFromPhotos).mockRejectedValue(error);
    const { result } = await open(['a']);
    await act(() => result.current.autofill());

    await waitFor(() => expect(result.current.isAutofilling).toBe(false));
    expect(result.current.draft.autofill).toMatchObject({ status: 'failed', warning });
  });
});

describe('uploads', () => {
  it('wait until they are allowed, then run two at a time', async () => {
    let active = 0;
    let most = 0;
    jest.mocked(uploadToStorage).mockImplementation(async (uri) => {
      most = Math.max(most, ++active);
      await new Promise((resolve) => setTimeout(resolve, 5));
      active--;
      return `https://storage/${uri}`;
    });
    const { result } = await open(['a', 'b', 'c', 'd', 'e']);
    expect(uploadToStorage).not.toHaveBeenCalled();

    await act(async () => result.current.startUploads());
    await waitFor(() =>
      expect(result.current.draft.photos.every((p) => p.uploadedUrl != null)).toBe(true),
    );
    expect(uploadToStorage).toHaveBeenCalledTimes(5);
    expect(most).toBe(2);
  });

  it('can be retried after a failure', async () => {
    jest.mocked(uploadToStorage).mockRejectedValueOnce(new Error('offline'));
    const { result } = await open(['a']);
    await act(async () => result.current.startUploads());
    const [photo] = result.current.draft.photos;
    await waitFor(() => expect(result.current.getUploadState(photo)).toBe('failed'));

    await act(async () => result.current.retryUpload(photo));
    await waitFor(() => expect(result.current.draft.photos[0].uploadedUrl).toBeTruthy());
  });

  it('are deleted when their photo is removed while uploading', async () => {
    let finish: (url: string) => void = () => undefined;
    jest.mocked(uploadToStorage).mockReturnValue(new Promise((resolve) => (finish = resolve)));
    const { result } = await open(['a']);
    await act(async () => result.current.startUploads());
    await act(async () => result.current.removePhoto(result.current.draft.photos[0]));
    await act(async () => finish('https://storage/a'));
    expect(deleteFromStorage).toHaveBeenCalledWith('https://storage/a');
  });

  it('are deleted when they end after the flow was closed', async () => {
    let finish: (url: string) => void = () => undefined;
    jest.mocked(uploadToStorage).mockReturnValue(new Promise((resolve) => (finish = resolve)));
    const { result, unmount } = await open(['a']);
    await act(async () => result.current.startUploads());
    await unmount();
    finish('https://storage/a');
    await waitFor(() => expect(deleteFromStorage).toHaveBeenCalledWith('https://storage/a'));
  });

  it('stay in storage once a report with them may have arrived', async () => {
    const { result, unmount } = await open(['a', 'b']);
    await act(async () => result.current.startUploads());
    await waitFor(() =>
      expect(result.current.draft.photos.every((p) => p.uploadedUrl != null)).toBe(true),
    );
    await act(async () => result.current.markPhotosSent());
    await unmount();

    const { result: reopened } = await open();
    await act(async () => reopened.current.removePhoto(reopened.current.draft.photos[0]));
    await act(async () => reopened.current.discard());
    expect(deleteDraftPhoto).toHaveBeenCalledTimes(2);
    expect(deleteFromStorage).not.toHaveBeenCalled();
  });
});

it('remembers at once that a report may have arrived, until the server refused it', async () => {
  const { result } = await open(['a']);
  await act(async () => result.current.startUploads());
  await waitFor(() => expect(result.current.draft.photos[0].uploadedUrl).toBeTruthy());
  const saved = async () => parseDraft(await AsyncStorage.getItem(KEY))?.photos[0].isSent;

  // The app may be closed right after this.
  await act(async () => result.current.markPhotosSent());
  expect(await saved()).toBe(true);

  await act(async () => result.current.unmarkPhotosSent());
  expect(await saved()).toBe(false);
  await act(async () => result.current.discard());
  expect(deleteFromStorage).toHaveBeenCalledTimes(1);
});

it('keeps nothing on the phone of a report that arrived, and saves the next one again', async () => {
  const { result } = await open(['a']);
  await act(async () => result.current.markPhotosSent());
  await act(async () => result.current.markArrived());
  expect(await AsyncStorage.getItem(KEY)).toBeNull();
  expect(deleteDraftPhoto).toHaveBeenCalledTimes(1);
  // The screen still shows it, and it can still change by itself.
  expect(result.current.draft.photos).toHaveLength(1);
  await act(async () => result.current.suggestAuthorities([]));
  // Longer than the pause before a change is saved.
  await act(() => new Promise((resolve) => setTimeout(resolve, 700)));
  expect(await AsyncStorage.getItem(KEY)).toBeNull();

  await act(async () => result.current.finish());
  await act(() => result.current.addPhoto(SHOT));
  await waitFor(async () =>
    expect(parseDraft(await AsyncStorage.getItem(KEY))?.photos).toHaveLength(1),
  );
});

it('deletes uploaded photos of a discarded draft, but not of a sent one', async () => {
  const { result } = await open(['a']);
  await act(async () => result.current.startUploads());
  await waitFor(() => expect(result.current.draft.photos[0].uploadedUrl).toBeTruthy());

  await act(async () => result.current.finish());
  expect(deleteFromStorage).not.toHaveBeenCalled();
  expect(deleteDraftPhoto).toHaveBeenCalledTimes(1);
  expect(result.current.draft).toEqual(EMPTY_DRAFT);

  await act(() => result.current.addPhoto(SHOT));
  await act(async () => result.current.startUploads());
  await waitFor(() => expect(result.current.draft.photos[0].uploadedUrl).toBeTruthy());
  await act(async () => result.current.discard());
  expect(deleteFromStorage).toHaveBeenCalledTimes(1);
});
