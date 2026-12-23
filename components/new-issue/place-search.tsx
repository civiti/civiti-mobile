import { useEffect } from 'react';
import {
  ActivityIndicator,
  BackHandler,
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui/button';
import { IconSymbol } from '@/components/ui/icon-symbol';
import { TextInput } from '@/components/ui/text-input';
import { Localization } from '@/constants/localization';
import { Spacing } from '@/constants/spacing';
import { Colors } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { usePlaceSearch } from '@/hooks/use-place-search';
import type { PlaceSuggestion } from '@/types/places';

import { PlaceAttribution } from './place-attribution';
import type { Point } from './place-state';

/** The server refuses a longer text. */
const MAX_SEARCH_LENGTH = 120;

const text = Localization.newIssue;

type IconName = Parameters<typeof IconSymbol>[0]['name'];

type PlaceSearchProps = {
  value: string;
  onChangeText: (value: string) => void;
  /** Results near this point come first. */
  near: Point;
  onPick: (suggestion: PlaceSuggestion, attribution: string) => void;
  onUseTyped: (address: string) => void;
  onClose: () => void;
};

function getKindIcon({ kind }: PlaceSuggestion): IconName {
  if (kind === 'address') return 'mappin.circle.fill';
  if (kind === 'street') return 'signpost.right.fill';
  return 'building.2.fill';
}

/** The text as people compare it: "strada resita 14" is "Strada Reșița 14". */
const simplify = (value: string) =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

/** Covers the place screen while the user looks for an address. */
export function PlaceSearch({
  value,
  onChangeText,
  near,
  onPick,
  onUseTyped,
  onClose,
}: PlaceSearchProps) {
  const colors = Colors[useColorScheme() ?? 'light'];
  const insets = useSafeAreaInsets();
  const { results, isSearching, hasFailed, hasNoResults, retry } = usePlaceSearch(value, near);

  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose();
      return true;
    });
    return () => subscription.remove();
  }, [onClose]);

  const typed = value.trim().replace(/\s+/g, ' ');
  const isSuggested = results?.items.some(({ label, address }) =>
    [label, address].some((name) => simplify(name) === simplify(typed)),
  );
  // Only after an answer, so that no result pushes it away from under a finger.
  const canUseTyped = (results != null || hasFailed) && !isSuggested;

  return (
    <KeyboardAvoidingView
      behavior="padding"
      style={[
        StyleSheet.absoluteFill,
        { backgroundColor: colors.surface, paddingTop: insets.top },
      ]}
    >
      <View style={styles.header}>
        <Pressable
          style={styles.iconButton}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel={Localization.actions.back}
        >
          <IconSymbol name="chevron.left" size={24} color={colors.text} />
        </Pressable>
        <View style={styles.field}>
          <TextInput
            value={value}
            onChangeText={onChangeText}
            placeholder={text.searchPlaceholder}
            accessibilityLabel={text.searchPlaceholder}
            maxLength={MAX_SEARCH_LENGTH}
            autoFocus
            selectTextOnFocus
            autoCorrect={false}
            autoCapitalize="words"
            returnKeyType="search"
          />
        </View>
        {value ? (
          <Pressable
            style={styles.iconButton}
            onPress={() => onChangeText('')}
            accessibilityRole="button"
            accessibilityLabel={text.clearSearch}
          >
            <IconSymbol name="xmark.circle.fill" size={24} color={colors.textSecondary} />
          </Pressable>
        ) : null}
      </View>

      <ScrollView style={styles.list} keyboardShouldPersistTaps="handled">
        {results?.items.map((suggestion) => (
          <SearchRow
            key={`${suggestion.address} ${suggestion.latitude} ${suggestion.longitude}`}
            icon={getKindIcon(suggestion)}
            label={suggestion.label}
            secondaryText={suggestion.secondaryText}
            onPress={() => onPick(suggestion, results.attribution)}
          />
        ))}
        {isSearching && !results ? (
          <ActivityIndicator style={styles.message} color={colors.textSecondary} />
        ) : null}
        {hasNoResults ? (
          <ThemedText type="body" style={styles.message}>
            {text.noResults}
          </ThemedText>
        ) : null}
        {hasFailed ? (
          <View style={styles.message}>
            <ThemedText type="body" style={{ color: colors.error }}>
              {text.searchFailed}
            </ThemedText>
            <Button
              variant="secondary"
              title={Localization.actions.retry}
              onPress={() => void retry()}
            />
          </View>
        ) : null}
        {canUseTyped ? (
          <SearchRow
            icon="pencil"
            label={text.useTypedAddress(typed)}
            onPress={() => onUseTyped(typed)}
          />
        ) : null}
      </ScrollView>

      {results?.items.length ? (
        <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, Spacing.sm) }]}>
          <PlaceAttribution>{results.attribution}</PlaceAttribution>
        </View>
      ) : null}
    </KeyboardAvoidingView>
  );
}

function SearchRow({
  icon,
  label,
  secondaryText,
  onPress,
}: {
  icon: IconName;
  label: string;
  secondaryText?: string;
  onPress: () => void;
}) {
  const colors = Colors[useColorScheme() ?? 'light'];

  return (
    <Pressable
      style={({ pressed }) => [
        styles.row,
        { borderBottomColor: colors.border },
        pressed && { backgroundColor: colors.pressed },
      ]}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={secondaryText ? `${label}, ${secondaryText}` : label}
    >
      <IconSymbol name={icon} size={24} color={colors.textSecondary} />
      <View style={styles.rowText}>
        <ThemedText type="body">{label}</ThemedText>
        {secondaryText ? (
          <ThemedText type="caption" style={{ color: colors.textSecondary }}>
            {secondaryText}
          </ThemedText>
        ) : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: Spacing.sm,
  },
  iconButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  field: {
    flex: 1,
  },
  list: {
    flex: 1,
  },
  message: {
    padding: Spacing.lg,
    gap: Spacing.md,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    minHeight: 56,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  rowText: {
    flex: 1,
  },
  footer: {
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.sm,
  },
});
