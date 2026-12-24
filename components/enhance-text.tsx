import { type LayoutChangeEvent, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui/button';
import { Localization } from '@/constants/localization';
import { Spacing } from '@/constants/spacing';
import { useAnnouncement } from '@/hooks/use-announcement';
import type { useEnhanceText } from '@/hooks/use-enhance-text';
import { useThemeColor } from '@/hooks/use-theme-color';

const text = Localization.newIssue;

type EnhanceTextProps = {
  enhancement: ReturnType<typeof useEnhanceText>;
  /** The AI is still writing the text itself. */
  isAutofilling: boolean;
  onLayout: (event: LayoutChangeEvent) => void;
};

/** The button that has the AI reword the report, how that went, and the way back. */
export function EnhanceText({ enhancement, isAutofilling, onLayout }: EnhanceTextProps) {
  const textSecondary = useThemeColor({}, 'textSecondary');
  const { canEnhance, isEnhancing, note, hasNews, canUndo, enhance, undo } = enhancement;
  useAnnouncement(hasNews ? note : null);

  if (isAutofilling || (!canEnhance && !note)) return null;

  return (
    <View style={styles.container} onLayout={onLayout}>
      {canEnhance ? (
        <Button
          variant="secondary"
          size="small"
          title={text.enhance}
          isLoading={isEnhancing}
          hitSlop={Spacing.xs}
          style={styles.button}
          onPress={() => void enhance()}
        />
      ) : null}
      {note ? (
        <View style={styles.row} accessibilityLiveRegion="polite">
          <ThemedText type="caption" style={[styles.text, { color: textSecondary }]}>
            {note}
          </ThemedText>
          {canUndo ? (
            <Button
              variant="secondary"
              size="small"
              title={text.undoEnhance}
              hitSlop={Spacing.xs}
              onPress={undo}
            />
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: Spacing.sm,
  },
  button: {
    alignSelf: 'flex-start',
  },
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  // With less room than this, for example in large text, the button goes below.
  text: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 140,
  },
});
