import {
  type ComponentProps,
  type ReactNode,
  type Ref,
  useImperativeHandle,
  useRef,
} from 'react';
import {
  AccessibilityInfo,
  Keyboard,
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  TextInput,
  View,
  type ViewInstance,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { EnhanceText } from '@/components/enhance-text';
import { IssueFields } from '@/components/issue-fields';
import { ScreenHeader } from '@/components/screen-header';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Button } from '@/components/ui/button';
import { IconSymbol } from '@/components/ui/icon-symbol';
import { Localization } from '@/constants/localization';
import { BorderRadius, Spacing } from '@/constants/spacing';
import { Colors } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import type { useEnhanceText } from '@/hooks/use-enhance-text';
import type { useFollowSuggestions } from '@/hooks/use-suggested-authorities';
import type { DraftFields, IssueDraft } from '@/store/issue-draft';
import type { DraftGap, DraftGaps } from '@/utils/build-create-request';

const text = Localization.newIssue;

export type ReportFormHandle = {
  /** Scrolls to the first thing that is missing and has it read aloud. */
  showFirstGap: (gaps: DraftGaps) => void;
};

type ReportFormProps = {
  ref: Ref<ReportFormHandle>;
  title: string;
  onBack: () => void;
  draft: IssueDraft;
  errors: DraftGaps;
  suggestions: ReturnType<typeof useFollowSuggestions>;
  enhancement: ReturnType<typeof useEnhanceText>;
  isAutofilling?: boolean;
  /** While it is being sent, nothing may change. */
  isLocked: boolean;
  onFieldsChange: (change: Partial<DraftFields>) => void;
  onChangePlace: () => void;
  onChangeAuthorities: () => void;
  onRetrySuggestions: () => void;
  /** Above the fields. */
  children: ReactNode;
  /** Above the button that sends the report, always in sight. */
  messages?: ReactNode;
  button: ReactNode;
};

/** Everything a report says, on one screen. For a new report and for changing an old one. */
export function ReportForm({
  ref,
  title,
  onBack,
  draft,
  errors,
  suggestions,
  enhancement,
  isAutofilling = false,
  isLocked,
  onFieldsChange,
  onChangePlace,
  onChangeAuthorities,
  onRetrySuggestions,
  children,
  messages,
  button,
}: ReportFormProps) {
  const colors = Colors[useColorScheme() ?? 'light'];
  const insets = useSafeAreaInsets();
  const { place, authorities } = draft;

  const scrollView = useRef<ScrollViewInstance>(null);
  const positions = useRef<Partial<Record<DraftGap | 'fields', number>>>({});
  useImperativeHandle(ref, () => ({
    showFirstGap: (gaps) => {
      const [[gap, message] = []] = Object.entries(gaps) as [DraftGap, string][];
      if (!gap || !message) return;
      // Otherwise the list moves back to the text field that is still being written in.
      Keyboard.dismiss();
      const { fields = 0, [gap]: position = 0 } = positions.current;
      const y = gap === 'authorities' ? position : fields + position;
      scrollView.current?.scrollTo({ y: Math.max(0, y - Spacing.lg), animated: true });
      AccessibilityInfo.announceForAccessibility(message);
    },
  }));

  // ─── Keyboard ─────────────────────────────────────────────────

  const content = useRef<ViewInstance>(null);
  const scrollOffset = useRef(0);
  const visibleHeight = useRef(0);
  // The keyboard takes the lower half of the list, often with the field that was
  // tapped, and the description grows behind the button while it is written. What is below
  // the description must stay in sight too: a button, and why the AI stopped.
  const roomBelowInput = useRef<number>(Spacing.lg);
  const showFocusedInput = () => {
    // Does not exist on web.
    const input = TextInput.State.currentlyFocusedInput?.();
    if (!input || !content.current) return;
    input.measureLayout(content.current, (_x, y, _width, height) => {
      const showEnd = y + height + roomBelowInput.current - visibleHeight.current;
      const showStart = y - Spacing.lg;
      const target = Math.min(showEnd, showStart);
      if (target > scrollOffset.current) {
        scrollView.current?.scrollTo({ y: target, animated: true });
      }
    });
  };

  return (
    <ThemedView style={styles.screen}>
      <KeyboardAvoidingView style={[styles.screen, isLocked && styles.locked]} behavior="padding">
        <ScreenHeader title={title} onBack={onBack} />

        <ScrollView
          ref={scrollView}
          style={styles.screen}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          scrollEventThrottle={16}
          onScroll={(event) => {
            scrollOffset.current = event.nativeEvent.contentOffset.y;
          }}
          onLayout={(event) => {
            visibleHeight.current = event.nativeEvent.layout.height;
            showFocusedInput();
          }}
          onContentSizeChange={showFocusedInput}
        >
          <View ref={content} style={styles.content}>
            {children}

            <View
              onLayout={(event) => {
                positions.current.fields = event.nativeEvent.layout.y;
              }}
            >
              <IssueFields
                fields={draft.fields}
                onChange={(change) => {
                  enhancement.noticeEdit(change);
                  onFieldsChange(change);
                }}
                errors={errors}
                unsureFields={draft.autofill?.unsureFields}
                isLoading={isAutofilling}
                onFieldLayout={(name, y) => {
                  positions.current[name] = y;
                }}
              >
                <EnhanceText
                  enhancement={enhancement}
                  isAutofilling={isAutofilling}
                  onLayout={(event) => {
                    roomBelowInput.current = event.nativeEvent.layout.height + 2 * Spacing.sm;
                    showFocusedInput();
                  }}
                />
              </IssueFields>
            </View>

            <View
              style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}
              onLayout={(event) => {
                positions.current.authorities = event.nativeEvent.layout.y;
              }}
            >
              <ChoiceRow
                icon="mappin.and.ellipse"
                label={text.placeLabel}
                value={[place?.address, place?.district].filter(Boolean).join(', ')}
                hint={text.changePlace}
                onPress={onChangePlace}
              />
              <View style={[styles.divider, { backgroundColor: colors.border }]} />
              <ChoiceRow
                icon="building.2.fill"
                label={text.authoritiesLabel}
                value={
                  authorities.map(({ name }) => name).join(', ') ||
                  (suggestions.isChoosing || isAutofilling
                    ? Localization.states.loading
                    : text.noAuthorities)
                }
                hint={text.changeAuthorities}
                error={suggestions.hasFailed ? text.authoritiesFailed : errors.authorities}
                onPress={onChangeAuthorities}
              />
              {suggestions.hasFailed ? (
                <Button
                  variant="ghost"
                  size="small"
                  title={Localization.actions.retry}
                  hitSlop={Spacing.xs}
                  style={styles.retry}
                  onPress={onRetrySuggestions}
                />
              ) : null}
            </View>

            <ThemedText type="caption" style={{ color: colors.textSecondary }}>
              {text.publicNote}
            </ThemedText>
          </View>
        </ScrollView>

        <View
          style={[
            styles.bottomBar,
            {
              backgroundColor: colors.surface,
              borderTopColor: colors.border,
              paddingBottom: Math.max(insets.bottom, Spacing.md),
            },
          ]}
        >
          {messages ? (
            // Scrolls when large text leaves no room, so that the button stays in reach.
            <ScrollView
              style={styles.messages}
              contentContainerStyle={styles.messagesContent}
              keyboardShouldPersistTaps="handled"
            >
              {messages}
            </ScrollView>
          ) : null}
          {button}
        </View>
      </KeyboardAvoidingView>
    </ThemedView>
  );
}

type ChoiceRowProps = {
  icon: ComponentProps<typeof IconSymbol>['name'];
  label: string;
  value: string;
  /** What a tap does, for screen readers. */
  hint: string;
  error?: string;
  onPress: () => void;
};

/** A choice made on another screen. A tap opens that screen. */
function ChoiceRow({ icon, label, value, hint, error, onPress }: ChoiceRowProps) {
  const colors = Colors[useColorScheme() ?? 'light'];

  return (
    <Pressable
      style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.pressed }]}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={[label, value, error].filter(Boolean).join(', ')}
      accessibilityHint={hint}
    >
      <IconSymbol name={icon} size={20} color={colors.textSecondary} />
      <View style={styles.rowContent}>
        <ThemedText type="caption" style={{ color: colors.textSecondary }}>
          {label}
        </ThemedText>
        <ThemedText type="body">{value}</ThemedText>
        {error ? (
          <ThemedText type="caption" style={{ color: colors.error }}>
            {error}
          </ThemedText>
        ) : null}
      </View>
      <IconSymbol name="chevron.right" size={20} color={colors.textSecondary} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  locked: {
    pointerEvents: 'none',
  },
  content: {
    padding: Spacing.lg,
    paddingTop: Spacing.sm,
    gap: Spacing.lg,
  },
  card: {
    borderRadius: BorderRadius.sm,
    borderCurve: 'continuous',
    borderWidth: 1,
    overflow: 'hidden',
  },
  divider: {
    height: StyleSheet.hairlineWidth,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    minHeight: 56,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.sm,
  },
  rowContent: {
    flex: 1,
  },
  retry: {
    alignSelf: 'flex-start',
    marginLeft: Spacing.lg,
    marginBottom: Spacing.md,
  },
  bottomBar: {
    maxHeight: '60%',
    gap: Spacing.sm,
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  messages: {
    flexGrow: 0,
    flexShrink: 1,
  },
  messagesContent: {
    gap: Spacing.sm,
  },
});
