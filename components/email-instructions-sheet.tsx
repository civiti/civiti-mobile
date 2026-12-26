import { forwardRef, useCallback, useImperativeHandle, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui/button';
import {
  ThemedBottomSheet,
  type BottomSheetMethods,
} from '@/components/ui/bottom-sheet';
import { Localization } from '@/constants/localization';
import { Spacing } from '@/constants/spacing';
import { useThemeColor } from '@/hooks/use-theme-color';

export type EmailInstructionsSheetRef = {
  /**
   * `ready` is work that started when the sheet opened, such as getting the photos. The
   * button waits for it, however it ends, so that nothing is left on screen without a sign.
   */
  open: (onContinue: () => void, ready?: Promise<unknown>) => void;
  close: () => void;
};

export const EmailInstructionsSheet = forwardRef<EmailInstructionsSheetRef>(
  function EmailInstructionsSheet(_props, ref) {
    const sheetRef = useRef<BottomSheetMethods>(null);
    const onContinueRef = useRef<(() => void) | null>(null);
    const pendingContinueRef = useRef(false);
    const readyRef = useRef<Promise<unknown> | null>(null);
    /** Changes each time the sheet opens or closes, so that an old wait opens no email. */
    const visitRef = useRef(0);
    const [isWaiting, setIsWaiting] = useState(false);
    const textSecondary = useThemeColor({}, 'textSecondary');

    useImperativeHandle(ref, () => ({
      open: (onContinue: () => void, ready?: Promise<unknown>) => {
        onContinueRef.current = onContinue;
        readyRef.current = ready ?? null;
        pendingContinueRef.current = false;
        visitRef.current += 1;
        setIsWaiting(false);
        sheetRef.current?.snapToIndex(0);
      },
      close: () => {
        sheetRef.current?.close();
      },
    }));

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

    // Not onChange: it says nothing when the button is tapped while the sheet is still sliding up.
    const handleClose = useCallback(() => {
      visitRef.current += 1;
      setIsWaiting(false);
      if (pendingContinueRef.current) {
        pendingContinueRef.current = false;
        onContinueRef.current?.();
      }
    }, []);

    return (
      <ThemedBottomSheet ref={sheetRef} onClose={handleClose}>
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

        <Button
          title={Localization.email.instructionsContinue}
          variant="primary"
          onPress={handleContinue}
          isLoading={isWaiting}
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
  button: {
    width: '100%',
    marginTop: Spacing.sm,
  },
  waiting: {
    textAlign: 'center',
  },
});
