import { renderHook } from '@testing-library/react-native';
import { Dimensions, Platform, useWindowDimensions } from 'react-native';

import { useIsWindowedIpad } from '@/hooks/use-is-windowed-ipad';

jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: jest.fn(),
}));

const isWindowed = async (isPad: boolean, window: number[], screen: number[]) => {
  const size = ([width, height]: number[]) => ({ width, height, scale: 2, fontScale: 1 });
  jest.replaceProperty(Platform, 'OS', 'ios');
  Object.defineProperty(Platform, 'isPad', { configurable: true, get: () => isPad });
  jest.mocked(useWindowDimensions).mockReturnValue(size(window));
  jest.spyOn(Dimensions, 'get').mockReturnValue(size(screen));
  return (await renderHook(() => useIsWindowedIpad())).result.current;
};

it.each([
  ['a full screen', true, [820, 1180], [820, 1180], false],
  ['a full screen while the iPad is turned', true, [1180, 820], [820, 1180], false],
  ['half of the screen', true, [590, 820], [1180, 820], true],
  ['a lower window', true, [1180, 600], [1180, 820], true],
  ['an iPhone', false, [390, 800], [390, 844], false],
])('knows %s', async (_name, isPad, window, screen, expected) => {
  expect(await isWindowed(isPad, window, screen)).toBe(expected);
});
