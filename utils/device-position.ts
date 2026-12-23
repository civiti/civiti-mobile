import * as Location from 'expo-location';

import type { DraftPosition } from '@/store/issue-draft';

import { withTimeout } from './with-timeout';

/** Indoors a fix can take minutes. After this long, searching is faster. */
const POSITION_TIMEOUT_MS = 10_000;

export type DevicePosition = DraftPosition | 'denied' | 'unavailable';

/** Where the phone is now. Asks for permission the first time. */
export async function getDevicePosition(): Promise<DevicePosition> {
  try {
    const { granted } = await Location.requestForegroundPermissionsAsync();
    if (!granted) return 'denied';
    const { coords } = await withTimeout(
      Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }),
      POSITION_TIMEOUT_MS,
    );
    return { latitude: coords.latitude, longitude: coords.longitude, accuracy: coords.accuracy };
  } catch (err) {
    console.warn('[device-position] No position:', err);
    return 'unavailable';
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
