import { forwardRef, useCallback, useImperativeHandle, useRef, useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui/button';
import {
  ThemedBottomSheet,
  type BottomSheetMethods,
} from '@/components/ui/bottom-sheet';
import { Localization } from '@/constants/localization';
import { Spacing } from '@/constants/spacing';
import { useAnnouncement } from '@/hooks/use-announcement';
import { useThemeColor } from '@/hooks/use-theme-color';
import type { IssuePhotoResponse } from '@/types/issues';
import {
  countPhotosInGallery,
  GalleryPermissionError,
  getRunningSave,
  savePhotosToGallery,
} from '@/utils/gallery-photos';

type OpenOptions = {
  /**
   * Work that started when the sheet opened, such as getting the photos to attach. The
   * button waits for it, however it ends, so that nothing is left on screen without a sign.
   */
  ready?: Promise<unknown>;
  /**
   * Photos that the chosen mail app cannot take from Civiti. The sheet offers to put them
   * in the gallery, from where the person attaches them by hand.
   */
  photosToSave?: readonly IssuePhotoResponse[];
};

export type EmailInstructionsSheetRef = {
  open: (onContinue: () => void, options?: OpenOptions) => void;
  close: () => void;
};

type SaveProblem = 'failed' | 'denied' | null;

const NO_PHOTOS: readonly IssuePhotoResponse[] = [];

export const EmailInstructionsSheet = forwardRef<EmailInstructionsSheetRef>(
  function EmailInstructionsSheet(_props, ref) {
    const sheetRef = useRef<BottomSheetMethods>(null);
    const onContinueRef = useRef<(() => void) | null>(null);
    const pendingContinueRef = useRef(false);
    const readyRef = useRef<Promise<unknown> | null>(null);
    /** Changes each time the sheet opens or closes, so that an old wait opens no email. */
    const visitRef = useRef(0);
    /** Changes each time the sheet opens, so that an answer about other photos is dropped. */
    const openingRef = useRef(0);
    const [isWaiting, setIsWaiting] = useState(false);

    const [photosToSave, setPhotosToSave] = useState(NO_PHOTOS);
    const [inGallery, setInGallery] = useState(0);
    const [isSaving, setIsSaving] = useState(false);
    const [saveProblem, setSaveProblem] = useState<SaveProblem>(null);
    const [hasTriedToSave, setHasTriedToSave] = useState(false);

    const textSecondary = useThemeColor({}, 'textSecondary');
    const errorColor = useThemeColor({}, 'error');

    useImperativeHandle(ref, () => ({
      open: (onContinue: () => void, { ready, photosToSave: photos = NO_PHOTOS }: OpenOptions = {}) => {
        onContinueRef.current = onContinue;
        readyRef.current = ready ?? null;
        pendingContinueRef.current = false;
        visitRef.current += 1;
        setIsWaiting(false);

        const opening = (openingRef.current += 1);
        setHasTriedToSave(false);
        setPhotosToSave(photos);
        setInGallery(0);
        setSaveProblem(null);
        const showCount = async () => {
          if (photos.length === 0) return;
          const count = await countPhotosInGallery(photos);
          if (opening === openingRef.current) setInGallery(count);
        };
        // A save from an earlier opening may still run. The email waits for it as for its own,
        // and what it saved is counted when it ends.
        const runningSave = getRunningSave();
        setIsSaving(runningSave !== null);
        if (runningSave) {
          void runningSave.then(showCount).then(() => {
            if (opening === openingRef.current) setIsSaving(false);
          });
        } else {
          void showCount();
        }

        sheetRef.current?.snapToIndex(0);
      },
      close: () => {
        sheetRef.current?.close();
      },
    }));

    const handleSave = useCallback(
      (again: boolean) => {
        const opening = openingRef.current;
        setHasTriedToSave(true);
        setIsSaving(true);
        setSaveProblem(null);
        savePhotosToGallery(photosToSave, { again })
          .then((count) => {
            if (opening !== openingRef.current) return;
            setInGallery(count);
            if (count === 0) setSaveProblem('failed');
          })
          .catch((err) => {
            if (opening !== openingRef.current) return;
            if (!(err instanceof GalleryPermissionError)) {
              console.warn('[email] Saving the photos to the gallery failed:', err);
            }
            setSaveProblem(err instanceof GalleryPermissionError ? 'denied' : 'failed');
          })
          .finally(() => {
            if (opening === openingRef.current) setIsSaving(false);
          });
      },
      [photosToSave],
    );

    const handleContinue = useCallback(() => {
      const closeAndContinue = () => {
        pendingContinueRef.current = true;
        sheetRef.current?.close();
      };
      if (!readyRef.current) {
        closeAndContinue();
        return;
      }

      const visit = visitRef.current;
      const afterWait = () => {
        if (visit !== visitRef.current) return;
        setIsWaiting(false);
        closeAndContinue();
      };
      setIsWaiting(true);
      readyRef.current.then(afterWait, afterWait);
    }, []);

    // The person closes the sheet while it waits: the wait must open no email, even if it ends
    // while the sheet is still sliding shut. If they pull the sheet back up, the button works again.
    const handleClosing = useCallback(() => {
      if (pendingContinueRef.current) return;
      visitRef.current += 1;
      setIsWaiting(false);
    }, []);

    // Not onChange: it says nothing when the button is tapped while the sheet is still sliding up.
    const handleClose = useCallback(() => {
      visitRef.current += 1;
      setIsWaiting(false);
      if (pendingContinueRef.current) {
        pendingContinueRef.current = false;
        onContinueRef.current?.();
      }
    }, []);

    const count = photosToSave.length;
    const allInGallery = count > 0 && inGallery >= count;
    const saveStatus =
      saveProblem === 'denied'
        ? Localization.email.savePermissionDenied
        : saveProblem === 'failed'
          ? Localization.email.saveFailed(count)
          : allInGallery
            ? Localization.email.photosInGallery(count)
            : // Before the first try, some photos may be there from the petition to another authority.
              inGallery > 0 && !isSaving
              ? Localization.email.photosPartlyInGallery(inGallery, count)
              : null;
    // What VoiceOver has to hear without being asked: the wait, and how the saving ended.
    useAnnouncement(
      isWaiting
        ? Localization.email.preparingPhotos
        : hasTriedToSave && !isSaving
          ? saveStatus
          : null,
    );

    return (
      <ThemedBottomSheet ref={sheetRef} onClose={handleClose} onClosing={handleClosing}>
        <ThemedText type="h3">{Localization.email.instructionsTitle}</ThemedText>

        <ThemedText type="body">{Localization.email.instructionsBody}</ThemedText>

        <View style={styles.placeholders}>
          {Localization.email.instructionsPlaceholders.map((item) => (
            <ThemedText key={item} type="caption" style={{ color: textSecondary }}>
              {item}
            </ThemedText>
          ))}
        </View>

        <ThemedText type="caption" style={{ color: textSecondary }}>
          {Localization.email.instructionsNote}
        </ThemedText>

        {count > 0 ? (
          <View style={styles.photos}>
            <ThemedText type="body">{Localization.email.manualPhotos(count)}</ThemedText>

            {saveStatus ? (
              <ThemedText
                type="caption"
                accessibilityLiveRegion="polite"
                style={{ color: saveProblem ? errorColor : textSecondary }}
              >
                {saveStatus}
              </ThemedText>
            ) : null}

            {allInGallery ? (
              <Button
                title={Localization.email.saveAgain}
                variant="ghost"
                size="small"
                isLoading={isSaving}
                onPress={() => handleSave(true)}
              />
            ) : (
              <Button
                title={Localization.email.savePhotos(count)}
                variant="secondary"
                isLoading={isSaving}
                onPress={() => handleSave(false)}
                style={styles.button}
              />
            )}

            {/* The save button stays: after a yes in Settings, a tap saves without starting over. */}
            {saveProblem === 'denied' ? (
              <Button
                title={Localization.newIssue.openSettings}
                variant="ghost"
                size="small"
                onPress={() => void Linking.openSettings()}
              />
            ) : null}
          </View>
        ) : null}

        <Button
          title={Localization.email.instructionsContinue}
          variant="primary"
          onPress={handleContinue}
          isLoading={isWaiting}
          // Opening the mail app sends Civiti to the background, where a save would stop halfway
          // and its result would never be seen.
          disabled={isSaving}
          style={styles.button}
        />

        {isWaiting ? (
          <ThemedText
            type="caption"
            accessibilityLiveRegion="polite"
            style={[styles.waiting, { color: textSecondary }]}
          >
            {Localization.email.preparingPhotos}
          </ThemedText>
        ) : null}
      </ThemedBottomSheet>
    );
  },
);

const styles = StyleSheet.create({
  placeholders: {
    gap: Spacing.xs,
  },
  photos: {
    gap: Spacing.sm,
    marginTop: Spacing.sm,
  },
  button: {
    width: '100%',
    marginTop: Spacing.sm,
  },
  waiting: {
    textAlign: 'center',
  },
});
