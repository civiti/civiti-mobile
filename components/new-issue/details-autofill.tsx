import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui/button';
import { IconSymbol } from '@/components/ui/icon-symbol';
import { Localization } from '@/constants/localization';
import { Spacing } from '@/constants/spacing';
import { useThemeColor } from '@/hooks/use-theme-color';
import type { DraftAutofill } from '@/store/issue-draft';
import { useIssueDraft } from '@/store/issue-draft-context';

const text = Localization.newIssue;

function getNote(autofill: DraftAutofill | null): string | null {
  if (!autofill) return null;
  if (autofill.isCivicIssue === false) return text.notCivic;
  if (autofill.status === 'stopped') return null;
  return autofill.warning ?? (autofill.status === 'failed' ? text.autofillFailed : text.autofilled);
}

/** Has the AI fill in the report when the screen opens, and says how it went. */
export function DetailsAutofill() {
  const textSecondary = useThemeColor({}, 'textSecondary');
  const accent = useThemeColor({}, 'accent');
  const { draft, isAutofilling, autofill, stopAutofill } = useIssueDraft();

  // Until then it is not known whether there is anything to offer.
  const [hasTried, setHasTried] = useState(false);
  useEffect(() => {
    void autofill().then(() => setHasTried(true));
  }, [autofill]);

  if (isAutofilling) {
    return (
      <View style={styles.row} accessibilityLiveRegion="polite">
        <ActivityIndicator size="small" color={accent} />
        <ThemedText type="caption" style={styles.text}>
          {text.autofilling}
        </ThemedText>
        <Button
          variant="secondary"
          size="small"
          title={text.writeMyself}
          hitSlop={Spacing.xs}
          onPress={stopAutofill}
        />
      </View>
    );
  }

  const note = getNote(draft.autofill);
  const canFill = hasTried && draft.autofill?.status !== 'done';
  if (!note && !canFill) return null;

  return (
    <View style={styles.container}>
      {note ? (
        <View style={styles.row} accessibilityLiveRegion="polite">
          <IconSymbol name="wand.and.stars" size={16} color={textSecondary} />
          <ThemedText type="caption" style={[styles.text, { color: textSecondary }]}>
            {note}
          </ThemedText>
        </View>
      ) : null}
      {canFill ? (
        <Button
          variant="secondary"
          size="small"
          title={text.autofill}
          hitSlop={Spacing.xs}
          style={styles.fillButton}
          onPress={() => void autofill({ isRequested: true })}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: Spacing.sm,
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
  fillButton: {
    alignSelf: 'flex-start',
  },
});
