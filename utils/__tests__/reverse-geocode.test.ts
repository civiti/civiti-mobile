import * as Location from 'expo-location';

import { reverseGeocode } from '@/utils/reverse-geocode';

jest.mock('expo-location', () => ({ reverseGeocodeAsync: jest.fn() }));

it('gives up on a lookup that never answers', async () => {
  jest.useFakeTimers();
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  jest.mocked(Location.reverseGeocodeAsync).mockReturnValue(new Promise(() => undefined));

  const result = reverseGeocode(44.43, 26.1);
  await jest.advanceTimersByTimeAsync(10_000);

  await expect(result).resolves.toEqual({ address: '', district: null });
});
