import { useEffect, useReducer, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PlaceAttribution } from '@/components/new-issue/place-attribution';
import { PlaceCard, PlaceNotices } from '@/components/new-issue/place-card';
import { PIN_HEIGHT, PlaceMap } from '@/components/new-issue/place-map';
import { PlaceSearch } from '@/components/new-issue/place-search';
import {
  CITY_CENTER,
  describePlace,
  getLookupPoint,
  getStartState,
  placeReducer,
  type Point,
} from '@/components/new-issue/place-state';
import { ScreenHeader } from '@/components/screen-header';
import { Button } from '@/components/ui/button';
import { IconSymbol } from '@/components/ui/icon-symbol';
import { Localization } from '@/constants/localization';
import { BorderRadius, Shadows, Spacing } from '@/constants/spacing';
import { Colors } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useAnnouncement } from '@/hooks/use-announcement';
import { usePlaceAt } from '@/hooks/use-place-search';
import type { DraftPlace } from '@/store/issue-draft';
import { getDevicePosition } from '@/utils/device-position';

const text = Localization.newIssue;

const LOCATION_PROBLEMS = {
  idle: null,
  finding: null,
  denied: text.locationDenied,
  off: text.locationOff,
  unavailable: text.locationFailed,
};

type PlacePickerProps = {
  /** The place chosen before. Read once, when the picker opens. */
  initialPlace: DraftPlace | null;
  /** Where to open without an initial place. Read once, when the picker opens. */
  startPosition?: (Point & { isPrecise: boolean }) | null;
  onConfirm: (place: DraftPlace) => void;
  onBack: () => void;
};

/** Full screen: a map that moves under a fixed pin, with the address on top and a search. */
export function PlacePicker({
  initialPlace,
  startPosition = null,
  onConfirm,
  onBack,
}: PlacePickerProps) {
  const colors = Colors[useColorScheme() ?? 'light'];
  const insets = useSafeAreaInsets();

  const [state, dispatch] = useReducer(
    placeReducer,
    { initialPlace, startPosition },
    getStartState,
  );
  const [isSearchOpen, setIsSearchOpen] = useState(state.pin == null);
  const [searchText, setSearchText] = useState('');

  const lookupPoint = getLookupPoint(state);
  const lookup = usePlaceAt(lookupPoint);
  const description = describePlace(state, lookup.data, lookup.isError);
  const { place, isUnverified, isOutside } = description;
  const locationProblem = LOCATION_PROBLEMS[state.location];
  useAnnouncement(locationProblem);
  useAnnouncement(isUnverified ? text.addressFailed : null);
  useAnnouncement(isOutside ? text.outsideArea : null);
  const addressBefore = lookup.isPending ? undefined : (lookup.data?.address ?? null);
  const attribution = lookup.data?.attribution ?? state.keptAddress?.attribution;
  const isLocating = state.location === 'finding';

  // The server may answer while the phone is still being located.
  const latestAddressBefore = useRef(addressBefore);
  useEffect(() => {
    latestAddressBefore.current = addressBefore;
  }, [addressBefore]);

  const goToMyLocation = async () => {
    dispatch({ type: 'locating' });
    const position = await getDevicePosition();
    dispatch({ type: 'located', position, addressBefore: latestAddressBefore.current });
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.surface }]}>
      <View
        style={styles.container}
        accessibilityElementsHidden={isSearchOpen}
        importantForAccessibility={isSearchOpen ? 'no-hide-descendants' : 'auto'}
      >
        <ScreenHeader title={text.placeTitle} onBack={onBack} />

        {/* Below the status bar on purpose: Apple Maps centres itself inside the safe area,
            so a map under the bar would report another point than the one at the pin. */}
        <View style={styles.container}>
          <PlaceMap
            target={state.target?.point ?? null}
            onMoveStart={() => dispatch({ type: 'left' })}
            onMoveEnd={(to) => {
              // Nobody can move a map under the search, so while it opens it only settles.
              if (isSearchOpen && !state.pin) return;
              dispatch({ type: 'moved', to, addressBefore });
            }}
          />

          <View style={styles.abovePin} pointerEvents="box-none">
            <PlaceCard
              description={description}
              isFinding={state.isMoving || (lookupPoint != null && lookup.isPending && !place)}
              onSearch={() => setIsSearchOpen(true)}
            />
          </View>

          <View style={styles.belowPin} pointerEvents="box-none">
            <Pressable
              style={[
                styles.locationButton,
                { backgroundColor: colors.surfaceElevated, borderColor: colors.border },
              ]}
              onPress={() => void goToMyLocation()}
              disabled={isLocating}
              accessibilityRole="button"
              accessibilityLabel={text.useMyLocation}
              accessibilityState={{ busy: isLocating, disabled: isLocating }}
            >
              {isLocating ? (
                <ActivityIndicator size="small" color={colors.text} />
              ) : (
                <IconSymbol name="location.fill" size={24} color={colors.text} />
              )}
            </Pressable>
            <PlaceNotices
              description={description}
              locationProblem={locationProblem}
              onRetry={() => void lookup.refetch()}
              onDistrictChange={(district) =>
                dispatch({ type: 'districtChosen', district, isGuess: isUnverified })
              }
              onUseAddressAtPin={() => dispatch({ type: 'pinAddressUsed' })}
            />
          </View>
        </View>

        <View
          style={[
            styles.footer,
            { borderTopColor: colors.border, paddingBottom: Math.max(insets.bottom, Spacing.xs) },
          ]}
        >
          <Button
            title={text.confirmPlace}
            disabled={!place}
            onPress={() => place && onConfirm(place)}
          />
          <View style={styles.attribution}>
            {attribution ? <PlaceAttribution>{attribution}</PlaceAttribution> : null}
          </View>
        </View>
      </View>

      {isSearchOpen ? (
        <PlaceSearch
          value={searchText}
          onChangeText={setSearchText}
          near={state.pin ?? CITY_CENTER}
          onPick={(suggestion, credit) => {
            dispatch({ type: 'picked', suggestion, attribution: credit });
            setIsSearchOpen(false);
          }}
          onUseTyped={(address) => {
            dispatch({ type: 'typed', address });
            setIsSearchOpen(false);
          }}
          onClose={() => setIsSearchOpen(false)}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  abovePin: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: '50%',
    paddingBottom: PIN_HEIGHT,
  },
  belowPin: {
    position: 'absolute',
    top: '50%',
    left: 0,
    right: 0,
    bottom: 0,
    justifyContent: 'flex-end',
    paddingTop: Spacing.sm,
    // The logo of the map has to stay visible.
    paddingBottom: Spacing['2xl'],
  },
  locationButton: {
    alignSelf: 'flex-end',
    width: 48,
    height: 48,
    marginRight: Spacing.sm,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: BorderRadius.full,
    borderWidth: 1,
    ...Shadows.md,
  },
  footer: {
    gap: Spacing.sm,
    paddingTop: Spacing.md,
    paddingHorizontal: Spacing.lg,
    borderTopWidth: 1,
  },
  // Always two lines high. If it grew with its text, the map would shrink and shift.
  attribution: {
    minHeight: 42,
  },
});
