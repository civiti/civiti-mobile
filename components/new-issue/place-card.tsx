import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Button } from '@/components/ui/button';
import { IconSymbol } from '@/components/ui/icon-symbol';
import { Localization } from '@/constants/localization';
import { BorderRadius, Shadows, Spacing } from '@/constants/spacing';
import { BrandColors, Colors } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';

import type { PlaceDescription } from './place-state';

const text = Localization.newIssue;

type PlaceCardProps = {
  description: PlaceDescription;
  isFinding: boolean;
  onSearch: () => void;
};

/** The address and the sector at the pin. Tapping the address opens the search. */
export function PlaceCard({ description, isFinding, onSearch }: PlaceCardProps) {
  const colors = Colors[useColorScheme() ?? 'light'];
  const { address, district } = description;

  const isUnknown = !address && district != null;
  const addressLine =
    address ??
    (isFinding ? text.findingAddress : isUnknown ? text.unknownAddress : text.searchPlaceholder);

  return (
    <Card>
      <Pressable
        style={styles.addressRow}
        onPress={onSearch}
        accessibilityRole="button"
        accessibilityLabel={addressLine}
        accessibilityHint={text.searchPlaceholder}
      >
        <ThemedText
          type={address ? 'bodyBold' : 'body'}
          style={[styles.address, !address && !isUnknown && { color: colors.textSecondary }]}
        >
          {addressLine}
        </ThemedText>
        {isFinding ? (
          <ActivityIndicator size="small" color={colors.textSecondary} />
        ) : (
          <IconSymbol name="magnifyingglass" size={20} color={colors.textSecondary} />
        )}
      </Pressable>
      {district ? (
        <View style={[styles.badge, { backgroundColor: colors.infoMuted }]}>
          <ThemedText type="caption">{district}</ThemedText>
        </View>
      ) : null}
    </Card>
  );
}

type PlaceNoticesProps = {
  description: PlaceDescription;
  /** Why the phone's own location is missing, after the user asked for it. */
  locationProblem: string | null;
  onRetry: () => void;
  onDistrictChange: (district: string) => void;
  onUseAddressAtPin: () => void;
};

/** What may still be wrong with the place. Nothing at all when it looks right. */
export function PlaceNotices({
  description,
  locationProblem,
  onRetry,
  onDistrictChange,
  onUseAddressAtPin,
}: PlaceNoticesProps) {
  const colors = Colors[useColorScheme() ?? 'light'];
  const { district, districtOptions, addressAtPin, isOutside, isUnverified, needsMove } =
    description;

  const canChooseDistrict = districtOptions.length > 0;
  if (!canChooseDistrict && !isOutside && !locationProblem && !addressAtPin && !needsMove) {
    return null;
  }

  return (
    <Card>
      {isOutside ? <ThemedText type="caption">{text.outsideArea}</ThemedText> : null}

      {isUnverified ? (
        <View style={styles.failure}>
          <ThemedText type="caption" style={[styles.failureText, { color: colors.error }]}>
            {text.addressFailed}
          </ThemedText>
          <Button
            variant="secondary"
            size="small"
            title={Localization.actions.retry}
            onPress={onRetry}
            hitSlop={Spacing.xs}
          />
        </View>
      ) : null}

      {locationProblem ? (
        <ThemedText type="caption" style={{ color: colors.error }}>
          {locationProblem}
        </ThemedText>
      ) : null}

      {canChooseDistrict ? (
        <>
          <ThemedText type="caption">
            {isUnverified ? text.chooseDistrict : text.nearBorder}
          </ThemedText>
          <View style={styles.chips} accessibilityRole="radiogroup">
            {districtOptions.map((option) => {
              const isSelected = option === district;
              return (
                <Pressable
                  key={option}
                  style={[
                    styles.chip,
                    isSelected
                      ? { backgroundColor: colors.accent, borderColor: colors.accent }
                      : { borderColor: colors.textSecondary },
                  ]}
                  onPress={() => onDistrictChange(option)}
                  accessibilityRole="radio"
                  accessibilityLabel={option}
                  accessibilityState={{ checked: isSelected }}
                >
                  <ThemedText
                    type="bodyBold"
                    style={isSelected && { color: BrandColors.oxfordBlue }}
                  >
                    {option}
                  </ThemedText>
                </Pressable>
              );
            })}
          </View>
        </>
      ) : null}

      {addressAtPin ? (
        <Pressable
          style={styles.offer}
          onPress={onUseAddressAtPin}
          accessibilityRole="button"
          accessibilityLabel={`${text.addressAtPin(addressAtPin)}. ${text.useAddressAtPin}`}
        >
          <ThemedText type="caption">{text.addressAtPin(addressAtPin)}</ThemedText>
          <ThemedText type="bodyBold" style={styles.offerAction}>
            {text.useAddressAtPin}
          </ThemedText>
        </Pressable>
      ) : null}

      {needsMove ? <ThemedText type="caption">{text.moveMap}</ThemedText> : null}
    </Card>
  );
}

/** Scrolls when large text or a small screen leaves too little room on the map. */
function Card({ children }: { children: ReactNode }) {
  const colors = Colors[useColorScheme() ?? 'light'];

  return (
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={styles.scrollContent}
      alwaysBounceVertical={false}
    >
      <View
        style={[
          styles.card,
          { backgroundColor: colors.surfaceElevated, borderColor: colors.border },
        ]}
        accessibilityLiveRegion="polite"
      >
        {children}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: {
    flexGrow: 0,
  },
  scrollContent: {
    padding: Spacing.sm,
  },
  card: {
    gap: Spacing.sm,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    borderRadius: BorderRadius.md,
    borderCurve: 'continuous',
    borderWidth: 1,
    ...Shadows.md,
  },
  addressRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    minHeight: 44,
  },
  address: {
    flex: 1,
  },
  badge: {
    alignSelf: 'flex-start',
    paddingHorizontal: Spacing.sm,
    paddingVertical: Spacing.xxs,
    borderRadius: BorderRadius.xs,
    borderCurve: 'continuous',
  },
  failure: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: Spacing.sm,
  },
  // With less room than this, for example in large text, the button goes below.
  failureText: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 140,
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.sm,
  },
  chip: {
    justifyContent: 'center',
    minHeight: 44,
    paddingHorizontal: Spacing.lg,
    borderRadius: BorderRadius.full,
    borderCurve: 'continuous',
    borderWidth: 1,
  },
  offer: {
    justifyContent: 'center',
    minHeight: 44,
  },
  offerAction: {
    textDecorationLine: 'underline',
  },
});
