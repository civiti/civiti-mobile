import { useCallback, useEffect, useRef } from 'react';

import type { DraftPosition } from '@/store/issue-draft';
import { getDevicePosition, type DevicePosition } from '@/utils/device-position';
import { withTimeout } from '@/utils/with-timeout';

/** About 20 meters on foot, no more than the error of a usual position. */
const MAX_AGE_MS = 15_000;
/** The map opens where the photos were taken, so it waits for this, but not for long. */
const MAX_WAIT_MS = 5_000;

type Lookup = { position: Promise<DevicePosition>; validUntil: number };

/**
 * Tells where a photo taken now was taken. The first lookup starts with the camera,
 * so the system asks about location before the first photo and not over it.
 */
export function useShotPosition(isCameraOn: boolean): () => Promise<DraftPosition | null> {
  const last = useRef<Lookup | null>(null);

  const lookUp = useCallback(() => {
    if (last.current && Date.now() < last.current.validUntil) return last.current.position;

    const lookup: Lookup = { position: getDevicePosition(), validUntil: Infinity };
    last.current = lookup;
    void lookup.position.then((position) => {
      // Asking for access again, or to turn location on, would interrupt every photo.
      if (position === 'denied' || position === 'off') return;
      lookup.validUntil = position === 'unavailable' ? 0 : Date.now() + MAX_AGE_MS;
    });
    return lookup.position;
  }, []);

  useEffect(() => {
    if (isCameraOn) void lookUp();
  }, [isCameraOn, lookUp]);

  return useCallback(async () => {
    const position = await withTimeout(lookUp(), MAX_WAIT_MS).catch(() => null);
    return typeof position === 'string' ? null : position;
  }, [lookUp]);
}
