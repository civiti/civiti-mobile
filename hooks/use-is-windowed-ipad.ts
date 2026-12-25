import { Dimensions, Platform, useWindowDimensions } from 'react-native';

export const isIpad = () => Platform.OS === 'ios' && Platform.isPad;

/** True on an iPad while the app fills only a part of the screen, like in Split View. */
export function useIsWindowedIpad(): boolean {
  'use no memo'; // The compiler would keep the first screen, but the app can move to another one.
  const { width, height } = useWindowDimensions();
  if (!isIpad()) return false;
  const screen = Dimensions.get('screen');
  // Turning the iPad can change one before the other, so the longer sides are compared, and
  // the shorter ones. One point is left for rounding.
  return (
    Math.max(width, height) < Math.max(screen.width, screen.height) - 1 ||
    Math.min(width, height) < Math.min(screen.width, screen.height) - 1
  );
}
