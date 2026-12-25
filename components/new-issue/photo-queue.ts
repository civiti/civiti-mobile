import { useCallback, useRef, useState } from 'react';
import { Alert } from 'react-native';

import { Localization } from '@/constants/localization';
import type { DraftPhoto, DraftPosition } from '@/store/issue-draft';
import { useIssueDraft } from '@/store/issue-draft-context';

type PhotoFile = { uri: string; width: number };

/** A photo that is not in the draft yet. It has no `uri` until the camera delivers it. */
export type PendingPhoto = { id: number; uri: string | null };

/**
 * Saves photos in the order they were taken, while the camera stays usable. One at a
 * time, because full-size photos need a lot of memory.
 */
export function usePhotoQueue() {
  const { addPhoto, setPhotoPosition } = useIssueDraft();
  const [pending, setPending] = useState<PendingPhoto[]>([]);
  const nextId = useRef(0);
  const saving = useRef<Promise<unknown>>(Promise.resolve());
  const locating = useRef<Promise<unknown>>(Promise.resolve());

  const add = useCallback(
    (file: Promise<PhotoFile>, position: Promise<DraftPosition | null>) => {
      const id = nextId.current++;
      setPending((all) => [...all, { id, uri: null }]);

      const save = async (previous: Promise<unknown>): Promise<DraftPhoto | null> => {
        try {
          const { uri, width } = await file;
          setPending((all) => all.map((photo) => (photo.id === id ? { id, uri } : photo)));
          await previous;
          return await addPhoto({ uri, width });
        } catch (err) {
          console.warn('[new-issue] Saving a photo failed:', err);
          Alert.alert(Localization.newIssue.photoFailed);
          return null;
        } finally {
          setPending((all) => all.filter((photo) => photo.id !== id));
        }
      };
      const saved = save(saving.current);
      saving.current = saved;

      const locate = async (previous: Promise<unknown>) => {
        const [photo, place] = await Promise.all([saved, position]);
        if (photo && place) setPhotoPosition(photo.id, place);
        await previous;
      };
      locating.current = locate(locating.current);
    },
    [addPhoto, setPhotoPosition],
  );

  const waitUntilSaved = useCallback(() => saving.current, []);
  /** Also knows where every photo was taken, or that this can't be found out. */
  const waitUntilLocated = useCallback(() => locating.current, []);

  return { pending, add, waitUntilSaved, waitUntilLocated };
}
