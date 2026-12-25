import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AuthorityPicker } from '@/components/authority-picker';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Button } from '@/components/ui/button';
import { Localization } from '@/constants/localization';
import { Spacing } from '@/constants/spacing';
import { MAX_AUTHORITIES } from '@/constants/validation';
import { useThemeColor } from '@/hooks/use-theme-color';
import { getProblemType, type DraftAuthority, type IssueDraft } from '@/store/issue-draft';

const text = Localization.newIssue;

type AuthoritySheetProps = {
  draft: IssueDraft;
  onChange: (authorities: DraftAuthority[]) => void;
  onDone: () => void;
};

/** The content of a screen with `presentation: 'modal'`. Every tap counts at once. */
export function AuthoritySheet({ draft, onChange, onDone }: AuthoritySheetProps) {
  const insets = useSafeAreaInsets();
  const textSecondary = useThemeColor({}, 'textSecondary');

  return (
    <ThemedView style={styles.screen}>
      {/* On iOS this screen is a sheet, which starts below the status bar. */}
      <View
        style={[
          styles.header,
          { paddingTop: Platform.OS === 'ios' ? Spacing.lg : insets.top + Spacing.sm },
        ]}
      >
        <ThemedText type="h3" style={styles.title} accessibilityRole="header">
          {text.authoritiesTitle}
        </ThemedText>
        <Button size="small" title={text.done} hitSlop={Spacing.xs} onPress={onDone} />
      </View>

      {/* On iOS the list moves by itself: the sheet's own position would confuse this view. */}
      <KeyboardAvoidingView
        style={styles.screen}
        behavior="padding"
        enabled={Platform.OS !== 'ios'}
      >
        <ScrollView
          automaticallyAdjustKeyboardInsets
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          contentContainerStyle={[
            styles.content,
            { paddingBottom: insets.bottom + Spacing['2xl'] },
          ]}
        >
          <ThemedText type="caption" style={{ color: textSecondary }}>
            {text.authoritiesSubtitle(MAX_AUTHORITIES)}
          </ThemedText>
          <AuthorityPicker
            district={draft.place?.district ?? ''}
            problemType={getProblemType(draft)}
            category={draft.fields.category}
            value={draft.authorities}
            onChange={onChange}
          />
        </ScrollView>
      </KeyboardAvoidingView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: Spacing.md,
    paddingHorizontal: Spacing.lg,
    paddingBottom: Spacing.sm,
  },
  // With less room than this, for example in large text, the button goes below.
  title: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 200,
  },
  content: {
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.sm,
    gap: Spacing.lg,
  },
});
