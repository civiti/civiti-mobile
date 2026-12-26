import { act, render, screen, within } from '@testing-library/react-native';
import { BackHandler, Keyboard, StyleSheet, Text } from 'react-native';

import type { ReactNode } from 'react';

import { ThemedBottomSheet } from '@/components/ui/bottom-sheet';

type SheetProps = {
  onAnimate: (from: number, to: number) => void;
  onChange: (index: number) => void;
  onClose: () => void;
  containerStyle: object;
  backdropComponent?: object;
  accessible: boolean;
  children: ReactNode;
  contentContainerStyle: object;
};
const mockSheet = { props: {} as SheetProps, close: jest.fn() };
jest.mock('expo-router', () => ({ useFocusEffect: jest.requireActual('react').useEffect }));
jest.mock('@gorhom/bottom-sheet', () => {
  const { View } = jest.requireActual('react-native');
  return {
    __esModule: true,
    BottomSheetBackdrop: () => null,
    useBottomSheet: () => ({ close: mockSheet.close }),
    BottomSheetScrollView: ({ children, contentContainerStyle }: SheetProps) => (
      <View testID="measured" style={contentContainerStyle}>
        {children}
      </View>
    ),
    default: function MockSheet(props: SheetProps) {
      mockSheet.props = props;
      return (
        <View testID="sheet" style={props.containerStyle}>
          {props.children}
        </View>
      );
    },
  };
});

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 34, left: 0, right: 0 }),
}));

// Opening a sheet does nothing until the library has measured its content, and it measures only
// its own containers. This mock can't show that, so the test checks the container itself.
it('puts any content in a container that the library measures', async () => {
  await render(
    <ThemedBottomSheet contentStyle={{ gap: 99 }}>
      <Text>content</Text>
    </ThemedBottomSheet>,
  );
  const measured = screen.getByTestId('measured', { includeHiddenElements: true });
  expect(within(measured).getByText('content', { includeHiddenElements: true })).toBeTruthy();
  // The library drops the third and later styles of a list.
  expect(measured.props.style).toMatchObject({ gap: 99, paddingBottom: 16 + 34 });
});

it('closes the keyboard of the screen when it opens', async () => {
  const dismiss = jest.spyOn(Keyboard, 'dismiss');
  await render(<ThemedBottomSheet>{null}</ThemedBottomSheet>);
  await act(() => mockSheet.props.onAnimate(-1, 0));
  expect(dismiss).toHaveBeenCalledTimes(1);
  await act(() => mockSheet.props.onAnimate(0, -1));
  expect(dismiss).toHaveBeenCalledTimes(1);
});

it('is invisible from the end of closing until it starts to open', async () => {
  const opacity = () =>
    StyleSheet.flatten(screen.getByTestId('sheet', { includeHiddenElements: true }).props.style)
      ?.opacity;
  await render(<ThemedBottomSheet>{null}</ThemedBottomSheet>);
  expect(opacity()).toBe(0);

  await act(() => mockSheet.props.onAnimate(-1, 0));
  expect(opacity()).toBeUndefined();
  await act(() => mockSheet.props.onAnimate(0, -1));
  expect(opacity()).toBeUndefined();
  await act(() => mockSheet.props.onClose());
  expect(opacity()).toBe(0);
});

it('says when it has closed, and lets VoiceOver reach what is inside', async () => {
  const onClose = jest.fn();
  await render(<ThemedBottomSheet onClose={onClose}>{null}</ThemedBottomSheet>);
  expect(mockSheet.props.accessible).toBe(false);
  await act(() => mockSheet.props.onAnimate(-1, 0));
  expect(onClose).not.toHaveBeenCalled();
  await act(() => mockSheet.props.onClose());
  expect(onClose).toHaveBeenCalledTimes(1);
});

// The library reports only this when Reduce Motion is on.
it('shows itself when it opens without an animation', async () => {
  const onChange = jest.fn();
  await render(<ThemedBottomSheet onChange={onChange}>{null}</ThemedBottomSheet>);
  const getStyle = () => StyleSheet.flatten(screen.getByTestId('sheet', { includeHiddenElements: true }).props.style);
  expect(getStyle()).toMatchObject({ opacity: 0 });
  await act(() => mockSheet.props.onChange(0));
  expect(getStyle()?.opacity).not.toBe(0);
  expect(onChange).toHaveBeenCalledWith(0);
});

// The backdrop of a closed sheet would darken a window that became taller, and take its taps.
it('has a backdrop only while it is open', async () => {
  await render(<ThemedBottomSheet>{null}</ThemedBottomSheet>);
  expect(mockSheet.props.backdropComponent).toBeUndefined();
  await act(() => mockSheet.props.onAnimate(-1, 0));
  expect(mockSheet.props.backdropComponent).toBeDefined();
  await act(() => mockSheet.props.onClose());
  expect(mockSheet.props.backdropComponent).toBeUndefined();
});

it.each([
  ['closes the sheet', true, 1],
  ['does nothing when the sheet needs an answer', false, 0],
])('the back button of Android %s, and leaves the screen alone', async (_name, canClose, times) => {
  mockSheet.close.mockClear();
  type Listener = Parameters<typeof BackHandler.addEventListener>[1];
  const listeners = new Set<Listener>();
  jest.spyOn(BackHandler, 'addEventListener').mockImplementation((_event, listener) => {
    listeners.add(listener);
    return { remove: () => listeners.delete(listener) };
  });
  await render(<ThemedBottomSheet enablePanDownToClose={canClose}>{null}</ThemedBottomSheet>);
  expect(listeners.size).toBe(0);
  await act(() => mockSheet.props.onAnimate(-1, 0));
  expect([...listeners].map((listener) => listener({} as never))).toEqual([true]);
  expect(mockSheet.close).toHaveBeenCalledTimes(times);
  await act(() => mockSheet.props.onClose());
  expect(listeners.size).toBe(0);
});
