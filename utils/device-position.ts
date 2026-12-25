import * as Location from 'expo-location';

import type { DraftPosition } from '@/store/issue-draft';

import { withTimeout } from './with-timeout';

/** Indoors a fix can take minutes. After this long, searching is faster. */
const POSITION_TIMEOUT_MS = 10_000;

/** A walking person moves about this much in a second. */
const WALKING_METERS_PER_SECOND = 1.5;

/** 'off': location is turned off for the whole phone. */
export type LocationProblem = 'denied' | 'off' | 'unavailable';

export type DevicePosition = DraftPosition | LocationProblem;

/** For the whole phone. True when it can't be told. */
const isLocationOn = () => Location.hasServicesEnabledAsync().catch(() => true);

/** Where the phone is now. Asks for permission the first time. */
export async function getDevicePosition(): Promise<DevicePosition> {
  try {
    const { granted } = await Location.requestForegroundPermissionsAsync();
    if (!granted) return 'denied';
    const { coords, timestamp } = await withTimeout(
      Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.High,
        // Android also offers to turn on a better accuracy, again after every refusal.
        mayShowUserSettingsDialog: !(await isLocationOn()),
      }),
      POSITION_TIMEOUT_MS,
    );
    // iOS may answer with an earlier position, and the person has moved since.
    const age = Math.max(0, Date.now() - timestamp) / 1000;
    return {
      latitude: coords.latitude,
      longitude: coords.longitude,
      accuracy: (coords.accuracy ?? 0) + age * WALKING_METERS_PER_SECOND,
    };
  } catch (err) {
    console.warn('[device-position] No position:', err);
    return (await isLocationOn()) ? 'unavailable' : 'off';
  }
}

/** The place stored in a gallery photo, when it has one. */
export function getExifPosition(exif: Record<string, unknown> | null | undefined): DraftPosition | null {
  const latitude = readCoordinate(exif?.GPSLatitude, exif?.GPSLatitudeRef, 'S');
  const longitude = readCoordinate(exif?.GPSLongitude, exif?.GPSLongitudeRef, 'W');
  if (latitude == null || longitude == null) return null;
  // Cameras write 0, 0 when they had no fix.
  if (latitude === 0 && longitude === 0) return null;
  const error = Number(exif?.GPSHPositioningError);
  return { latitude, longitude, accuracy: error > 0 ? error : null };
}

function readCoordinate(value: unknown, ref: unknown, negativeRef: string): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  return ref === negativeRef ? -Math.abs(value) : value;
}
