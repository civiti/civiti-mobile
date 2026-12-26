import GorhomBottomSheet, {
  BottomSheetBackdrop,
  BottomSheetScrollView,
  type BottomSheetBackdropProps,
  useBottomSheet,
} from '@gorhom/bottom-sheet';
import { useFocusEffect } from 'expo-router';
import { forwardRef, useCallback, useState } from 'react';
import type { PropsWithChildren } from 'react';
import { BackHandler, Keyboard, StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Localization } from '@/constants/localization';
import { BorderRadius, Spacing } from '@/constants/spacing';
import { useThemeColor } from '@/hooks/use-theme-color';

export type BottomSheetMethods = GorhomBottomSheet;

type ThemedBottomSheetProps = PropsWithChildren<{
  /** Heights to offer besides the height of the content. */
  snapPoints?: (string | number)[];
  contentStyle?: StyleProp<ViewStyle>;
  onChange?: (index: number) => void;
  /** Called each time the sheet has closed, even if it was closed before it had fully opened. */
  onClose?: () => void;
  /**
   * Called when the sheet starts to slide shut, whoever asked for it. The person can still
   * catch it and pull it back up, and then `onClose` does not follow.
   */
  onClosing?: () => void;
  enablePanDownToClose?: boolean;
  backdropPressBehavior?: 'close' | 'none' | 'collapse';
}>;

/** The back button of Android closes the open sheet, not the screen under it. */
function BackButton({ closes }: { closes: boolean }) {
  const { close } = useBottomSheet();
  useFocusEffect(
    useCallback(() => {
      const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
        if (closes) close();
        return true;
      });
      return () => subscription.remove();
    }, [closes, close]),
  );
  return null;
}

export const ThemedBottomSheet = forwardRef<GorhomBottomSheet, ThemedBottomSheetProps>(
  function ThemedBottomSheet({ snapPoints, contentStyle, onChange, onClose, onClosing, enablePanDownToClose = true, backdropPressBehavior = 'close', children }, ref) {
    const surfaceColor = useThemeColor({}, 'surface');
    const borderColor = useThemeColor({}, 'border');
    const { bottom } = useSafeAreaInsets();

    // The library puts a closed sheet just below the window once, when it mounts. In a window
    // that became taller, like a turned iPad, it would show, so a closed sheet is invisible and has
    // no backdrop.
    const [isVisible, setIsVisible] = useState(false);
    const showIfOpen = useCallback((index: number) => {
      if (index < 0) return;
      // No sheet has a text field, so a keyboard still open from the screen would only cover it.
      Keyboard.dismiss();
      setIsVisible(true);
    }, []);
    // With Reduce Motion a sheet opens in one step, which onAnimate doesn't report.
    const handleChange = useCallback((index: number) => {
      showIfOpen(index);
      onChange?.(index);
    }, [showIfOpen, onChange]);
    const handleClose = useCallback(() => {
      setIsVisible(false);
      onClose?.();
    }, [onClose]);

    const renderBackdrop = useCallback(
      (props: BottomSheetBackdropProps) => (
        <BottomSheetBackdrop
          {...props}
          disappearsOnIndex={-1}
          appearsOnIndex={0}
          opacity={0.5}
          pressBehavior={backdropPressBehavior}
          accessible={backdropPressBehavior !== 'none'}
          accessibilityLabel={Localization.actions.close}
          accessibilityHint={Localization.actions.closeSheetHint}
        />
      ),
      [backdropPressBehavior],
    );

    return (
      <GorhomBottomSheet
        ref={ref}
        index={-1}
        // The library makes the whole sheet one element, which hides its buttons from VoiceOver.
        accessible={false}
        snapPoints={snapPoints}
        enablePanDownToClose={enablePanDownToClose}
        onChange={handleChange}
        onAnimate={(_from, to) => {
          showIfOpen(to);
          if (to < 0) onClosing?.();
        }}
        onClose={handleClose}
        containerStyle={!isVisible && styles.closed}
        backdropComponent={isVisible ? renderBackdrop : undefined}
        backgroundStyle={[styles.background, { backgroundColor: surfaceColor }]}
        handleIndicatorStyle={[styles.handle, { backgroundColor: borderColor }]}
      >
        {/* The sheet opens only once it knows how tall its content is, and just the library's own
            containers tell it. With a plain View here, opening it does nothing at all. */}
        <BottomSheetScrollView
          // Flat, because the library uses only the first two styles of a list.
          contentContainerStyle={StyleSheet.flatten([
            styles.content,
            { paddingBottom: Spacing.lg + bottom },
            contentStyle,
          ])}
          keyboardShouldPersistTaps="handled"
        >
          {isVisible && <BackButton closes={enablePanDownToClose} />}
          {children}
        </BottomSheetScrollView>
      </GorhomBottomSheet>
    );
  },
);

const styles = StyleSheet.create({
  background: {
    borderTopLeftRadius: BorderRadius.lg,
    borderTopRightRadius: BorderRadius.lg,
  },
  handle: {
    width: 40,
  },
  content: {
    padding: Spacing.lg,
    gap: Spacing.md,
  },
  closed: {
    opacity: 0,
  },
});
