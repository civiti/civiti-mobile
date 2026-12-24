import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, use, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';

import { Localization } from '@/constants/localization';
import { ISSUE_DRAFT_KEY } from '@/constants/storage-keys';
import { MAX_DRAFT_PHOTOS, MAX_ISSUE_PHOTOS } from '@/constants/validation';
import { ApiError } from '@/services/errors';
import { autofillFromPhotos } from '@/services/autofill';
import { ensureAiConsent } from '@/utils/ai-consent';
import { deleteFromStorage, uploadToStorage } from '@/utils/photo-upload';
import { withTimeout } from '@/utils/with-timeout';
import {
  deleteDraftPhoto,
  getDraftPhotoUri,
  readPhotoForAi,
  saveDraftPhoto,
} from '@/utils/draft-photos';

import {
  EMPTY_DRAFT,
  parseDraft,
  draftReducer,
  hasAnyPhoto,
  serializeDraft,
  type DraftAction,
  type DraftAuthority,
  type IssueDraft,
  type DraftFields,
  type DraftPhoto,
  type DraftPlace,
  type DraftPosition,
  type DraftTexts,
} from './issue-draft';

const SAVE_DELAY_MS = 500;
const MAX_CLEANUP_MS = 5_000;
const PARALLEL_UPLOADS = 2;

export type UploadState = 'waiting' | 'uploading' | 'failed' | 'done';

type IssueDraftContextValue = {
  draft: IssueDraft;
  /** The draft right now, for work that began before the last render. */
  getDraft: () => IssueDraft;
  /** True until the saved draft, if any, is loaded. */
  isLoading: boolean;

  /**
   * Keeps a taken or chosen photo and deletes `source`, a temporary copy. Rejects when
   * it can't be read. Null when there is no room for it or the flow was closed.
   */
  addPhoto: (source: { uri: string; width: number }) => Promise<DraftPhoto | null>;
  /** Where a photo was taken is often known only after it was saved. */
  setPhotoPosition: (id: string, position: DraftPosition) => void;
  removePhoto: (photo: DraftPhoto) => void;

  setPlace: (place: DraftPlace) => void;
  editFields: (change: Partial<DraftFields>) => void;
  /** For another wording of the same text. Skips what is no longer as in `from`. */
  replaceTexts: (from: Partial<DraftTexts>, to: Partial<DraftTexts>) => void;
  /** Takes back what `replaceTexts` did. */
  restoreTexts: () => void;
  suggestAuthorities: (authorities: DraftAuthority[]) => void;
  editAuthorities: (authorities: DraftAuthority[]) => void;

  isAutofilling: boolean;
  /**
   * Lets the AI fill in the report from the photos, after asking for consent.
   * Does nothing when these photos were already read or the user said no before.
   * `isRequested`: the user asked for it now, so ask and read again.
   * Resolves once the user has answered. The reading goes on, see `isAutofilling`.
   */
  autofill: (options?: { isRequested?: boolean }) => Promise<void>;
  /** The user would rather write than wait. These photos are not read again by themselves. */
  stopAutofill: () => void;

  /** Photos stay on the phone until this is called. */
  startUploads: () => void;
  getUploadState: (photo: DraftPhoto) => UploadState;
  retryUpload: (photo: DraftPhoto) => void;

  /**
   * Call before sending, and wait for it: even a report that seems to fail can reach the
   * server, also when the app is closed before the answer. Never rejects, a phone without
   * free space can still send.
   */
  markPhotosSent: () => Promise<void>;
  /** Call when the server clearly refused the report, so no issue has these photos. */
  unmarkPhotosSent: () => void;
  /**
   * Call as soon as the server has the report. The phone keeps nothing of it, so that it can't
   * come back as a draft. The screen still shows it until `finish`.
   */
  markArrived: () => void;
  /** Deletes the draft with its photos, on the phone and in storage. */
  discard: () => void;
  /** Clears the draft after it was sent. The uploaded photos now belong to the issue. */
  finish: () => void;
};

const IssueDraftContext = createContext<IssueDraftContextValue | null>(null);

/** Only for photos that no report on the server can have. */
async function deleteUpload({ uploadedUrl, isSent }: DraftPhoto): Promise<void> {
  if (uploadedUrl && !isSent) await deleteFromStorage(uploadedUrl);
}

const getStorageKey = (userId: string) => `${ISSUE_DRAFT_KEY}/${userId}`;

/**
 * Deletes the draft of an account that no longer exists: nobody can open it again. Call it
 * before signing out, which takes away the right to delete the photos already uploaded.
 * Never rejects, it must not stop the user from signing out.
 */
export async function deleteSavedDraft(userId: string): Promise<void> {
  const storageKey = getStorageKey(userId);
  try {
    const photos = parseDraft(await AsyncStorage.getItem(storageKey))?.photos ?? [];
    photos.forEach(deleteDraftPhoto);
    await AsyncStorage.removeItem(storageKey);
    await withTimeout(Promise.all(photos.map(deleteUpload)), MAX_CLEANUP_MS);
  } catch (err) {
    console.warn('[new-issue] Deleting the saved draft failed:', err);
  }
}

function isSamePhotos(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((id, index) => id === b[index]);
}

export function IssueDraftProvider({ userId, children }: { userId: string; children: ReactNode }) {
  const [draft, setDraft] = useState(EMPTY_DRAFT);
  const [isLoading, setIsLoading] = useState(true);
  const storageKey = getStorageKey(userId);

  // The latest draft, for work that finishes after a later change. Always up to date,
  // also before the next render: photos are read right after they are added.
  const latest = useRef(draft);
  const dispatch = useCallback((action: DraftAction) => {
    latest.current = draftReducer(latest.current, action);
    setDraft(latest.current);
  }, []);
  const getDraft = useCallback(() => latest.current, []);

  // Work that ends after the flow was closed must not leave files behind.
  const isOpen = useRef(false);
  useEffect(() => {
    isOpen.current = true;
    return () => {
      isOpen.current = false;
    };
  }, []);

  // ─── Saving ───────────────────────────────────────────────────

  // A draft that could not be read may still be there, so nothing empty replaces it.
  const hasUnreadDraft = useRef(false);
  // The server has the report on the screen, so a later change of it is not saved either.
  const hasArrived = useRef(false);

  useEffect(() => {
    let isCurrent = true;
    AsyncStorage.getItem(storageKey)
      .then((raw) => {
        const saved = parseDraft(raw);
        if (isCurrent && saved) dispatch({ type: 'restored', draft: saved });
      })
      .catch((err: unknown) => {
        console.warn('[new-issue] Loading the draft failed:', err);
        hasUnreadDraft.current = true;
      })
      .finally(() => {
        if (isCurrent) setIsLoading(false);
      });
    return () => {
      isCurrent = false;
    };
  }, [storageKey, dispatch]);

  const save = useCallback(
    async (value: IssueDraft) => {
      const isEmpty = value.photos.length === 0 || hasArrived.current;
      if (isEmpty && hasUnreadDraft.current) return;
      hasUnreadDraft.current = false;
      try {
        if (isEmpty) await AsyncStorage.removeItem(storageKey);
        else await AsyncStorage.setItem(storageKey, serializeDraft(value));
      } catch (err) {
        console.warn('[new-issue] Saving the draft failed:', err);
      }
    },
    [storageKey],
  );

  useEffect(() => {
    if (isLoading) return;
    const timer = setTimeout(() => void save(draft), SAVE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [draft, isLoading, save]);

  // Closing the flow must not lose the last half second.
  const isLoadingRef = useRef(isLoading);
  useEffect(() => {
    isLoadingRef.current = isLoading;
  }, [isLoading]);
  useEffect(
    () => () => {
      if (!isLoadingRef.current) void save(latest.current);
    },
    [save],
  );

  // ─── Photos ───────────────────────────────────────────────────

  const addPhoto = useCallback<IssueDraftContextValue['addPhoto']>(
    async (source) => {
      const photo = await saveDraftPhoto(source);
      if (!isOpen.current || latest.current.photos.length >= MAX_ISSUE_PHOTOS) {
        deleteDraftPhoto(photo);
        return null;
      }
      dispatch({ type: 'photoAdded', photo });
      return photo;
    },
    [dispatch],
  );

  // ─── AI ───────────────────────────────────────────────────────

  const [isAutofilling, setIsAutofilling] = useState(false);
  const running = useRef<{ photoIds: string[]; controller: AbortController } | null>(null);

  const stopReading = useCallback(() => {
    running.current?.controller.abort();
    running.current = null;
    setIsAutofilling(false);
  }, []);

  const removePhoto = useCallback(
    (photo: DraftPhoto) => {
      dispatch({ type: 'photoRemoved', id: photo.id });
      // At once, so that a saved draft never has a photo that is deleted already.
      void save(latest.current);
      // A text about photos that are all gone helps nobody.
      if (running.current && !hasAnyPhoto(latest.current.photos, running.current.photoIds)) {
        stopReading();
      }
      deleteDraftPhoto(photo);
      void deleteUpload(photo);
    },
    [dispatch, save, stopReading],
  );

  const stopAutofill = useCallback(() => {
    if (!running.current) return;
    const { photoIds } = running.current;
    stopReading();
    dispatch({ type: 'autofillStopped', photoIds });
  }, [dispatch, stopReading]);

  const readPhotos = useCallback(
    async (photos: DraftPhoto[], photoIds: string[]) => {
      stopReading();
      const run = { photoIds, controller: new AbortController() };
      running.current = run;
      setIsAutofilling(true);
      try {
        const images = await Promise.all(photos.map(readPhotoForAi));
        const response = await autofillFromPhotos(images, run.controller.signal);
        if (running.current === run) dispatch({ type: 'autofilled', photoIds, response });
      } catch (err) {
        if (running.current !== run) return;
        console.warn('[new-issue] Autofill failed:', err);
        const isOverLimit = err instanceof ApiError && err.status === 429;
        dispatch({
          type: 'autofillFailed',
          photoIds,
          warning: isOverLimit ? Localization.newIssue.autofillLimit : Localization.newIssue.autofillFailed,
        });
      } finally {
        if (running.current === run) {
          running.current = null;
          setIsAutofilling(false);
        }
      }
    },
    [dispatch, stopReading],
  );

  const autofill = useCallback<IssueDraftContextValue['autofill']>(
    async ({ isRequested = false } = {}) => {
      const photos = latest.current.photos.slice(0, MAX_DRAFT_PHOTOS);
      const photoIds = photos.map((photo) => photo.id);
      if (photos.length === 0) return;

      const doneFor = running.current?.photoIds ?? latest.current.autofill?.photoIds;
      const isDone = doneFor != null && isSamePhotos(doneFor, photoIds);
      if (isDone && !(isRequested && !running.current)) return;

      if (await ensureAiConsent(userId, { askAgain: isRequested })) {
        void readPhotos(photos, photoIds);
      }
    },
    [readPhotos, userId],
  );

  useEffect(() => () => running.current?.controller.abort(), []);

  // ─── Uploads ──────────────────────────────────────────────────

  const [isUploadAllowed, setIsUploadAllowed] = useState(false);
  const [uploads, setUploads] = useState<Record<string, 'uploading' | 'failed'>>({});

  const upload = useCallback(
    async (photo: DraftPhoto) => {
      setUploads((all) => ({ ...all, [photo.id]: 'uploading' }));
      try {
        const url = await uploadToStorage(getDraftPhotoUri(photo), userId);
        if (isOpen.current && latest.current.photos.some(({ id }) => id === photo.id)) {
          dispatch({ type: 'photoUploaded', id: photo.id, url });
        } else {
          void deleteFromStorage(url);
        }
        setUploads(({ [photo.id]: _, ...others }) => others);
      } catch (err) {
        console.warn('[new-issue] Upload failed:', err);
        setUploads((all) => ({ ...all, [photo.id]: 'failed' }));
      }
    },
    [dispatch, userId],
  );

  useEffect(() => {
    if (!isUploadAllowed) return;
    const activeCount = Object.values(uploads).filter((state) => state === 'uploading').length;
    draft.photos
      .filter((photo) => !photo.uploadedUrl && !uploads[photo.id])
      .slice(0, Math.max(0, PARALLEL_UPLOADS - activeCount))
      .forEach((photo) => void upload(photo));
  }, [isUploadAllowed, draft.photos, uploads, upload]);

  const startUploads = useCallback(() => setIsUploadAllowed(true), []);

  const getUploadState = useCallback(
    (photo: DraftPhoto): UploadState =>
      photo.uploadedUrl ? 'done' : (uploads[photo.id] ?? 'waiting'),
    [uploads],
  );

  const retryUpload = useCallback(
    (photo: DraftPhoto) => setUploads(({ [photo.id]: _, ...others }) => others),
    [],
  );

  // ─── End ──────────────────────────────────────────────────────

  const markArrived = useCallback(() => {
    hasArrived.current = true;
    void save(latest.current);
    latest.current.photos.forEach(deleteDraftPhoto);
  }, [save]);

  const finish = useCallback(() => {
    hasArrived.current = false;
    stopReading();
    setIsUploadAllowed(false);
    const { photos } = latest.current;
    dispatch({ type: 'cleared' });
    void save(latest.current);
    photos.forEach(deleteDraftPhoto);
  }, [dispatch, save, stopReading]);

  const discard = useCallback(() => {
    const { photos } = latest.current;
    finish();
    photos.forEach((photo) => void deleteUpload(photo));
  }, [finish]);

  // These never change, so an effect can depend on them.
  const changes = useMemo(
    () =>
      ({
        setPhotoPosition: (id, position) => dispatch({ type: 'photoLocated', id, position }),
        setPlace: (place) => dispatch({ type: 'placeSet', place }),
        editFields: (change) => dispatch({ type: 'fieldEdited', change }),
        replaceTexts: (from, to) => dispatch({ type: 'textReplaced', from, to }),
        restoreTexts: () => dispatch({ type: 'textRestored' }),
        suggestAuthorities: (authorities) => dispatch({ type: 'authoritiesSuggested', authorities }),
        editAuthorities: (authorities) => dispatch({ type: 'authoritiesEdited', authorities }),
        // Saved at once: the app may be closed before the server answers.
        markPhotosSent: () => {
          dispatch({ type: 'photosSent' });
          return save(latest.current);
        },
        unmarkPhotosSent: () => {
          dispatch({ type: 'photosRefused' });
          void save(latest.current);
        },
      }) satisfies Partial<IssueDraftContextValue>,
    [dispatch, save],
  );

  const value = useMemo<IssueDraftContextValue>(
    () => ({
      draft,
      getDraft,
      isLoading,
      addPhoto,
      removePhoto,
      isAutofilling,
      autofill,
      stopAutofill,
      startUploads,
      getUploadState,
      retryUpload,
      markArrived,
      discard,
      finish,
      ...changes,
    }),
    [
      draft,
      getDraft,
      isLoading,
      addPhoto,
      removePhoto,
      isAutofilling,
      autofill,
      stopAutofill,
      startUploads,
      getUploadState,
      retryUpload,
      markArrived,
      discard,
      finish,
      changes,
    ],
  );

  return <IssueDraftContext value={value}>{children}</IssueDraftContext>;
}

export function useIssueDraft(): IssueDraftContextValue {
  const context = use(IssueDraftContext);
  if (!context) throw new Error('useIssueDraft must be used within a IssueDraftProvider');
  return context;
}
