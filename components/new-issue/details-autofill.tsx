import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { EXTRA_FIELDS } from '@/components/issue-fields';
import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui/button';
import { IconSymbol } from '@/components/ui/icon-symbol';
import { Localization } from '@/constants/localization';
import { Spacing } from '@/constants/spacing';
import { useAnnouncement } from '@/hooks/use-announcement';
import { useThemeColor } from '@/hooks/use-theme-color';
import type { DraftAutofill } from '@/store/issue-draft';
import { useIssueDraft } from '@/store/issue-draft-context';

const text = Localization.newIssue;

function getNote(autofill: DraftAutofill | null): string | null {
  if (!autofill) return null;
  const { isCivicIssue, status, warning, filledFields } = autofill;
  if (isCivicIssue === false) return text.notCivic;

  // What an earlier run wrote stays, so that has to be said also when a later one did not end.
  const hasWritten = filledFields.some((name) => name !== 'category');
  if (status === 'stopped' && !hasWritten) return null;
  if (status === 'failed' && !hasWritten) return warning ?? text.autofillFailed;
  // The user had written everything already.
  if (filledFields.length === 0) return null;
  const hasFilledExtra = EXTRA_FIELDS.some((name) => filledFields.includes(name));
  const filled = hasFilledExtra ? text.autofilledWithDetails : text.autofilled;
  return status === 'failed' ? `${filled} ${text.autofillAgainFailed}` : filled;
}

type DetailsAutofillProps = {
  /** The user asked for a new text, also when the question about consent still comes first. */
  onRequest: () => void;
};

/** Has the AI fill in the report when the screen opens, and says how it went. */
export function DetailsAutofill({ onRequest }: DetailsAutofillProps) {
  const textSecondary = useThemeColor({}, 'textSecondary');
  const accent = useThemeColor({}, 'accent');
  const { draft, isAutofilling, autofill, stopAutofill } = useIssueDraft();

  // Until then it is not known whether there is anything to offer.
  const [hasTried, setHasTried] = useState(false);
  useEffect(() => {
    void autofill().then(() => setHasTried(true));
  }, [autofill]);

  const note = getNote(draft.autofill);
  // The note of an earlier visit is no news.
  const [hasRun, setHasRun] = useState(false);
  if (isAutofilling && !hasRun) setHasRun(true);
  useAnnouncement(hasRun && !isAutofilling ? note : null);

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
          onPress={() => {
            onRequest();
            void autofill({ isRequested: true });
          }}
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
