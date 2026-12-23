import * as Location from 'expo-location';

import { getDevicePosition } from '../device-position';

jest.mock('expo-location', () => ({
  Accuracy: { High: 4, Balanced: 3 },
  requestForegroundPermissionsAsync: jest.fn(),
  getCurrentPositionAsync: jest.fn(),
  hasServicesEnabledAsync: jest.fn(),
}));

const answer = (secondsAgo: number) =>
  ({
    coords: { latitude: 44.43, longitude: 26.1, accuracy: 10 },
    timestamp: Date.now() - secondsAgo * 1000,
  }) as Location.LocationObject;

beforeEach(() => {
  jest.useFakeTimers();
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  jest.mocked(Location.requestForegroundPermissionsAsync).mockResolvedValue({ granted: true } as never);
  jest.mocked(Location.hasServicesEnabledAsync).mockResolvedValue(true);
});
afterEach(() => jest.useRealTimers());

it('trusts an earlier position less, because the person has moved since', async () => {
  jest.mocked(Location.getCurrentPositionAsync).mockResolvedValueOnce(answer(0));
  expect(await getDevicePosition()).toEqual({ latitude: 44.43, longitude: 26.1, accuracy: 10 });

  jest.mocked(Location.getCurrentPositionAsync).mockResolvedValueOnce(answer(60));
  expect(await getDevicePosition()).toMatchObject({ accuracy: 100 });
});

it.each([
  ['unavailable', true],
  ['off', false],
])('says why there is no position: %s', async (problem, isOn) => {
  jest.mocked(Location.getCurrentPositionAsync).mockRejectedValue(new Error('no position'));
  jest.mocked(Location.hasServicesEnabledAsync).mockResolvedValue(isOn);
  expect(await getDevicePosition()).toBe(problem);
});
