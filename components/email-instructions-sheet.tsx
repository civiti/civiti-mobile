import { forwardRef, useCallback, useImperativeHandle, useRef } from 'react';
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
  open: (onContinue: () => void) => void;
  close: () => void;
};

export const EmailInstructionsSheet = forwardRef<EmailInstructionsSheetRef>(
  function EmailInstructionsSheet(_props, ref) {
    const sheetRef = useRef<BottomSheetMethods>(null);
    const onContinueRef = useRef<(() => void) | null>(null);
    const pendingContinueRef = useRef(false);
    const textSecondary = useThemeColor({}, 'textSecondary');

    useImperativeHandle(ref, () => ({
      open: (onContinue: () => void) => {
        onContinueRef.current = onContinue;
        pendingContinueRef.current = false;
        sheetRef.current?.snapToIndex(0);
      },
      close: () => {
        sheetRef.current?.close();
      },
    }));

    const handleContinue = useCallback(() => {
      pendingContinueRef.current = true;
      sheetRef.current?.close();
    }, []);

    // Not onChange: it says nothing when the button is tapped while the sheet is still sliding up.
    const handleClose = useCallback(() => {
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
          style={styles.button}
        />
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
});
