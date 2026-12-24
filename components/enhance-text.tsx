import { StyleSheet, View } from 'react-native';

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
};

/** The button that has the AI reword the report, how that went, and the way back. */
export function EnhanceText({ enhancement, isAutofilling }: EnhanceTextProps) {
  const textSecondary = useThemeColor({}, 'textSecondary');
  const { canEnhance, isEnhancing, note, canUndo, enhance, undo } = enhancement;
  useAnnouncement(note);

  if (isAutofilling || (!canEnhance && !note)) return null;

  return (
    <View style={styles.container}>
      {canEnhance ? (
        <Button
          variant="secondary"
          size="small"
          title={isEnhancing ? text.enhancing : text.enhance}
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
