import { type ReactNode, useState } from 'react';
import { type LayoutChangeEvent, Pressable, StyleSheet, View } from 'react-native';

import { SkeletonBlock } from '@/components/loading-skeleton';
import { ThemedText } from '@/components/themed-text';
import { CATEGORY_ICONS } from '@/components/ui/category-badge';
import { IconSymbol } from '@/components/ui/icon-symbol';
import { TextInput } from '@/components/ui/text-input';
import { UrgencySelector } from '@/components/urgency-selector';
import { IssueCategory } from '@/constants/enums';
import { Localization } from '@/constants/localization';
import { BorderRadius, Spacing } from '@/constants/spacing';
import { CategoryColors, Colors } from '@/constants/theme';
import {
  MAX_ISSUE_DESCRIPTION_LENGTH,
  MAX_ISSUE_NOTE_LENGTH,
  MAX_ISSUE_TITLE_LENGTH,
} from '@/constants/validation';
import { useColorScheme } from '@/hooks/use-color-scheme';
import type { DraftFieldName, DraftFields } from '@/store/issue-draft';
import { hexToRgba } from '@/utils/colors';

/** From this part of the limit on, the counter is worth its place. */
const COUNTER_START = 0.9;

/** In the part that is closed at first. */
export const EXTRA_FIELDS: DraftFieldName[] = ['urgency', 'desiredOutcome', 'communityImpact'];

const text = Localization.newIssue;

type RequiredFieldName = 'category' | 'title' | 'description';

type IssueFieldsProps = {
  fields: DraftFields;
  onChange: (change: Partial<DraftFields>) => void;
  errors?: Partial<Record<RequiredFieldName, string>>;
  /** Filled in by the AI, but worth a second look. */
  unsureFields?: DraftFieldName[];
  /** The AI is filling them in: the empty ones show it. */
  isLoading?: boolean;
  /** Where a field starts, from the top of this component. For scrolling to an error. */
  onFieldLayout?: (name: RequiredFieldName, y: number) => void;
  /** Right below the description. */
  children?: ReactNode;
};

export function IssueFields({
  fields,
  onChange,
  errors = {},
  unsureFields = [],
  isLoading = false,
  onFieldLayout,
  children,
}: IssueFieldsProps) {
  const scheme = useColorScheme() ?? 'light';
  const [isExpanded, setIsExpanded] = useState(false);
  const isUnsure = (name: DraftFieldName) => unsureFields.includes(name);
  const reportLayout = (name: RequiredFieldName) => (event: LayoutChangeEvent) =>
    onFieldLayout?.(name, event.nativeEvent.layout.y);

  return (
    <View style={styles.container}>
      <View style={styles.field} onLayout={reportLayout('category')}>
        <FieldLabel label={text.categoryLabel} isUnsure={isUnsure('category')} />
        <CategoryChips value={fields.category} onChange={(category) => onChange({ category })} />
        {errors.category ? (
          <ThemedText type="caption" style={{ color: Colors[scheme].error }}>
            {errors.category}
          </ThemedText>
        ) : null}
      </View>

      <TextField
        label={text.titleLabel}
        placeholder={text.titlePlaceholder}
        value={fields.title}
        onChangeText={(title) => onChange({ title: title.replace(/\n/g, ' ') })}
        maxLength={MAX_ISSUE_TITLE_LENGTH}
        isSingleParagraph
        error={errors.title}
        isUnsure={isUnsure('title')}
        isLoading={isLoading}
        onLayout={reportLayout('title')}
      />

      <View style={styles.field} onLayout={reportLayout('description')}>
        <TextField
          label={text.descriptionLabel}
          placeholder={text.descriptionPlaceholder}
          value={fields.description}
          onChangeText={(description) => onChange({ description })}
          maxLength={MAX_ISSUE_DESCRIPTION_LENGTH}
          error={errors.description}
          isUnsure={isUnsure('description')}
          isLoading={isLoading}
        />
        {children}
      </View>

      <View>
        <Pressable
          style={styles.moreButton}
          onPress={() => setIsExpanded(!isExpanded)}
          accessibilityRole="button"
          accessibilityLabel={text.moreDetails}
          accessibilityState={{ expanded: isExpanded }}
        >
          <ThemedText type="bodyBold" style={styles.moreTitle}>
            {text.moreDetails}
          </ThemedText>
          {!isExpanded && EXTRA_FIELDS.some(isUnsure) ? <UnsureMark /> : null}
          <IconSymbol
            name={isExpanded ? 'chevron.up' : 'chevron.down'}
            size={20}
            color={Colors[scheme].textSecondary}
          />
        </Pressable>

        {isExpanded ? (
          <View style={styles.more}>
            <View style={styles.field}>
              <FieldLabel label={text.urgencyLabel} isUnsure={isUnsure('urgency')} />
              <UrgencySelector
                value={fields.urgency}
                onValueChange={(urgency) => onChange({ urgency })}
              />
            </View>
            <TextField
              label={`${text.desiredOutcomeLabel} (${text.optional})`}
              placeholder={text.desiredOutcomePlaceholder}
              value={fields.desiredOutcome}
              onChangeText={(desiredOutcome) => onChange({ desiredOutcome })}
              maxLength={MAX_ISSUE_NOTE_LENGTH}
              isUnsure={isUnsure('desiredOutcome')}
              isLoading={isLoading}
            />
            <TextField
              label={`${text.communityImpactLabel} (${text.optional})`}
              placeholder={text.communityImpactPlaceholder}
              value={fields.communityImpact}
              onChangeText={(communityImpact) => onChange({ communityImpact })}
              maxLength={MAX_ISSUE_NOTE_LENGTH}
              isUnsure={isUnsure('communityImpact')}
              isLoading={isLoading}
            />
          </View>
        ) : null}
      </View>
    </View>
  );
}

// ─── Parts ──────────────────────────────────────────────────────

function CategoryChips({
  value,
  onChange,
}: {
  value: IssueCategory | null;
  onChange: (category: IssueCategory) => void;
}) {
  const scheme = useColorScheme() ?? 'light';

  return (
    <View
      style={styles.chips}
      accessibilityRole="radiogroup"
      accessibilityLabel={text.categoryLabel}
    >
      {Object.values(IssueCategory).map((category) => {
        const isSelected = category === value;
        const color = CategoryColors[category];
        return (
          <Pressable
            key={category}
            style={[
              styles.chip,
              isSelected
                ? { backgroundColor: hexToRgba(color, 0.2), borderColor: color }
                : { backgroundColor: Colors[scheme].surface, borderColor: Colors[scheme].border },
            ]}
            // A tap on the chosen one is no change: it must not count as edited.
            onPress={() => {
              if (!isSelected) onChange(category);
            }}
            accessibilityRole="radio"
            accessibilityState={{ checked: isSelected }}
            accessibilityLabel={Localization.category[category]}
          >
            <IconSymbol name={CATEGORY_ICONS[category]} size={16} color={color} />
            <ThemedText type="caption">{Localization.category[category]}</ThemedText>
          </Pressable>
        );
      })}
    </View>
  );
}

type TextFieldProps = {
  label: string;
  placeholder: string;
  value: string;
  onChangeText: (value: string) => void;
  maxLength: number;
  /** Return closes the keyboard instead of starting a new line. */
  isSingleParagraph?: boolean;
  error?: string;
  isUnsure: boolean;
  isLoading: boolean;
  onLayout?: (event: LayoutChangeEvent) => void;
};

function TextField({
  label,
  placeholder,
  value,
  onChangeText,
  maxLength,
  isSingleParagraph = false,
  error,
  isUnsure,
  isLoading,
  onLayout,
}: TextFieldProps) {
  const scheme = useColorScheme() ?? 'light';
  const isWaiting = isLoading && value === '';

  return (
    <View style={styles.field} onLayout={onLayout}>
      <FieldLabel label={label} isUnsure={isUnsure} />
      <View>
        <TextInput
          style={[styles.input, !isSingleParagraph && styles.longInput]}
          value={value}
          onChangeText={onChangeText}
          placeholder={isWaiting ? undefined : placeholder}
          // Never cut a longer text that did not come from this keyboard.
          maxLength={Math.max(maxLength, value.length)}
          multiline
          scrollEnabled={false}
          submitBehavior={isSingleParagraph ? 'blurAndSubmit' : 'newline'}
          returnKeyType={isSingleParagraph ? 'done' : 'default'}
          error={error}
          accessibilityLabel={label}
          accessibilityHint={error ?? (isUnsure ? text.checkField : undefined)}
        />
        {isWaiting ? (
          <View style={styles.skeleton}>
            <SkeletonBlock width="70%" />
          </View>
        ) : null}
      </View>
      {value.length >= maxLength * COUNTER_START ? (
        <ThemedText type="caption" style={[styles.counter, { color: Colors[scheme].textSecondary }]}>
          {text.charCount(value.length, maxLength)}
        </ThemedText>
      ) : null}
    </View>
  );
}

function FieldLabel({ label, isUnsure }: { label: string; isUnsure: boolean }) {
  return (
    <View style={styles.labelRow}>
      <ThemedText type="label" style={styles.label}>
        {label}
      </ThemedText>
      {isUnsure ? <UnsureMark /> : null}
    </View>
  );
}

function UnsureMark() {
  const scheme = useColorScheme() ?? 'light';
  return (
    <ThemedText
      type="badge"
      style={[styles.unsureMark, { backgroundColor: Colors[scheme].warningMuted }]}
    >
      {text.checkField}
    </ThemedText>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: Spacing.lg,
  },
  field: {
    gap: Spacing.sm,
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  label: {
    flexShrink: 1,
  },
  unsureMark: {
    paddingHorizontal: Spacing.sm,
    paddingVertical: Spacing.xxs,
    borderRadius: BorderRadius.xs,
    borderCurve: 'continuous',
    overflow: 'hidden',
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    minHeight: 44,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    borderRadius: BorderRadius.full,
    borderCurve: 'continuous',
    borderWidth: 1,
  },
  input: {
    height: 'auto',
    minHeight: 48,
    paddingVertical: Spacing.md,
    textAlignVertical: 'top',
  },
  longInput: {
    minHeight: 96,
  },
  skeleton: {
    position: 'absolute',
    top: Spacing.lg,
    left: Spacing.md,
    right: Spacing.md,
    pointerEvents: 'none',
  },
  counter: {
    alignSelf: 'flex-end',
    fontVariant: ['tabular-nums'],
  },
  moreButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    minHeight: 44,
  },
  moreTitle: {
    flexShrink: 1,
  },
  more: {
    gap: Spacing.lg,
    paddingTop: Spacing.sm,
  },
});
