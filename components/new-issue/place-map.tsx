import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import MapView, { PROVIDER_DEFAULT, type Region } from 'react-native-maps';

import { BorderRadius } from '@/constants/spacing';
import { useThemeColor } from '@/hooks/use-theme-color';
import { getDistanceMeters } from '@/utils/distance';

import { CITY_CENTER, type Point } from './place-state';

/** How much of the city is visible, in degrees: a few houses, or the centre. */
const CLOSE_DELTA = 0.004;
const CITY_DELTA = 0.05;
/** A map that moved less than this is only settling. */
const MOVING_METERS = 10;

const PIN_HEAD = 28;
const PIN_STEM = 16;
export const PIN_HEIGHT = PIN_HEAD + PIN_STEM;

type PlaceMapProps = {
  /** The map goes here each time this changes. Null shows the centre of the city. */
  target: Point | null;
  onMoveStart: () => void;
  onMoveEnd: (center: Point) => void;
};

const toRegion = ({ latitude, longitude }: Point, delta: number): Region => ({
  latitude,
  longitude,
  latitudeDelta: delta,
  longitudeDelta: delta,
});

const isNear = (a: Point, b: Point) => getDistanceMeters(a, b) <= MOVING_METERS;

/** A map that moves under a fixed pin. */
export function PlaceMap({ target, onMoveStart, onMoveEnd }: PlaceMapProps) {
  const headColor = useThemeColor({}, 'accent');
  const lineColor = useThemeColor({}, 'text');

  const map = useRef<MapView>(null);
  const [initialRegion] = useState(() =>
    target ? toRegion(target, CLOSE_DELTA) : toRegion(CITY_CENTER, CITY_DELTA),
  );
  const shownTarget = useRef(target);
  // Null until the map first stops, because it may start anywhere.
  const stoppedAt = useRef<Point | null>(null);
  const isMoving = useRef(false);

  useEffect(() => {
    if (!target || target === shownTarget.current) return;
    shownTarget.current = target;
    // Without an animation, there is nothing the user could interrupt halfway.
    map.current?.animateToRegion(toRegion(target, CLOSE_DELTA), 0);
  }, [target]);

  const handleChange = (region: Region) => {
    if (isMoving.current || !stoppedAt.current) return;
    if (isNear(stoppedAt.current, region)) return;
    isMoving.current = true;
    onMoveStart();
  };

  const handleChangeComplete = ({ latitude, longitude }: Region) => {
    const center = { latitude, longitude };
    const isFirstStop = !stoppedAt.current;
    isMoving.current = false;
    stoppedAt.current = center;

    // Before the map is ready, it ignores being sent somewhere and opens where it began.
    if (isFirstStop && isNear(initialRegion, center) && target && !isNear(target, center)) {
      map.current?.animateToRegion(toRegion(target, CLOSE_DELTA), 0);
      return;
    }
    onMoveEnd(center);
  };

  return (
    <View style={styles.container}>
      <MapView
        ref={map}
        testID="place-map"
        style={styles.map}
        provider={PROVIDER_DEFAULT}
        initialRegion={initialRegion}
        // Android reports the middle of the visible area, which a tilt moves away from the pin.
        pitchEnabled={false}
        rotateEnabled={false}
        toolbarEnabled={false}
        onRegionChange={handleChange}
        onRegionChangeComplete={handleChangeComplete}
      />
      <View style={styles.pinArea} pointerEvents="none">
        <View style={styles.pin}>
          <View style={[styles.head, { backgroundColor: headColor, borderColor: lineColor }]} />
          <View style={[styles.stem, { backgroundColor: lineColor }]} />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  map: {
    flex: 1,
  },
  pinArea: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // Twice the height of the pin, so that its tip is exactly in the middle of the map.
  pin: {
    height: PIN_HEIGHT * 2,
    alignItems: 'center',
  },
  head: {
    width: PIN_HEAD,
    height: PIN_HEAD,
    borderRadius: BorderRadius.full,
    borderWidth: 4,
  },
  stem: {
    width: 4,
    height: PIN_STEM,
    borderBottomLeftRadius: BorderRadius.full,
    borderBottomRightRadius: BorderRadius.full,
  },
});
