import type { PropsWithChildren } from 'react';
import { useMemo } from 'react';
import { Platform } from 'react-native';
import { SafeAreaInsetsContext, useSafeAreaInsets } from 'react-native-safe-area-context';

import { useIsWindowedIpad } from '@/hooks/use-is-windowed-ipad';

/** The buttons that close and resize a window end here, measured from its top. */
const WINDOW_CONTROLS_BOTTOM = 53;
const FIRST_IOS_WITH_CONTROLS = 26;

/**
 * Keeps our headers below the window buttons of iPadOS, which cover the top left corner,
 * where every screen has its way back. The safe area doesn't include them:
 * https://github.com/appandflow/react-native-safe-area-context/issues/819
 */
export function WindowControlsInset({ children }: PropsWithChildren) {
  const insets = useSafeAreaInsets();
  const isWindowed = useIsWindowedIpad();
  const hasControls =
    isWindowed && parseInt(String(Platform.Version), 10) >= FIRST_IOS_WITH_CONTROLS;

  const adjusted = useMemo(
    () => (hasControls ? { ...insets, top: Math.max(insets.top, WINDOW_CONTROLS_BOTTOM) } : insets),
    [hasControls, insets],
  );
  return (
    <SafeAreaInsetsContext.Provider value={adjusted}>{children}</SafeAreaInsetsContext.Provider>
  );
}
