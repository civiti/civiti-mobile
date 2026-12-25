import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { BorderRadius, Spacing } from '@/constants/spacing';
import { BrandColors } from '@/constants/theme';

const MAX_FONT_SCALE = 2;

type CameraNoticeProps = {
  message: string;
  actionLabel?: string;
  onAction?: () => void;
};

/** One line over the live view. */
export function CameraNotice({ message, actionLabel, onAction }: CameraNoticeProps) {
  return (
    <View style={styles.notice}>
      <ThemedText type="caption" style={styles.message} maxFontSizeMultiplier={MAX_FONT_SCALE}>
        {message}
      </ThemedText>
      {actionLabel != null && (
        <Pressable
          onPress={onAction}
          style={styles.action}
          accessibilityRole="button"
          accessibilityLabel={actionLabel}
        >
          <ThemedText type="bodyBold" style={styles.actionText} maxFontSizeMultiplier={MAX_FONT_SCALE}>
            {actionLabel}
          </ThemedText>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  notice: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignContent: 'center',
    alignItems: 'center',
    justifyContent: 'center',
    columnGap: Spacing.lg,
    minHeight: 48,
    marginTop: Spacing.md,
    marginHorizontal: Spacing.md,
    paddingHorizontal: Spacing.lg,
    borderRadius: BorderRadius.md,
    borderCurve: 'continuous',
    backgroundColor: BrandColors.oxfordBlue90,
  },
  message: {
    paddingVertical: Spacing.sm,
    color: BrandColors.white,
  },
  action: {
    minHeight: 48,
    justifyContent: 'center',
  },
  actionText: {
    color: BrandColors.orangeWeb,
  },
});
