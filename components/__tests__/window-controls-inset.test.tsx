import { render, screen } from '@testing-library/react-native';
import { Platform, Text } from 'react-native';
import { SafeAreaInsetsContext, useSafeAreaInsets } from 'react-native-safe-area-context';

import { WindowControlsInset } from '@/components/window-controls-inset';

const mockWindow = { isWindowed: false };
jest.mock('@/hooks/use-is-windowed-ipad', () => ({
  useIsWindowedIpad: () => mockWindow.isWindowed,
}));

const Top = () => <Text>{useSafeAreaInsets().top}</Text>;

it.each([
  ['a window', true, '26.1', 24, 53],
  ['a window that starts lower', true, '26.1', 60, 60],
  ['a window on an older iPadOS', true, '18.5', 24, 24],
  ['the full screen', false, '26.1', 24, 24],
])('leaves room for the window buttons in %s', async (_name, isWindowed, version, top, expected) => {
  mockWindow.isWindowed = isWindowed;
  jest.spyOn(Platform, 'Version', 'get').mockReturnValue(version as never);
  await render(
    <SafeAreaInsetsContext.Provider value={{ top, bottom: 20, left: 0, right: 0 }}>
      <WindowControlsInset>
        <Top />
      </WindowControlsInset>
    </SafeAreaInsetsContext.Provider>,
  );
  expect(screen.getByText(String(expected))).toBeTruthy();
});
