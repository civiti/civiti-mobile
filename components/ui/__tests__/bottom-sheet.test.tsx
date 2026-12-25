import { act, render, screen, within } from '@testing-library/react-native';
import { Keyboard, StyleSheet, Text } from 'react-native';

import type { ReactNode } from 'react';

import { ThemedBottomSheet } from '@/components/ui/bottom-sheet';

type SheetProps = {
  onAnimate: (from: number, to: number) => void;
  onChange: (index: number) => void;
  onClose: () => void;
  containerStyle: object;
  accessible: boolean;
  children: ReactNode;
  contentContainerStyle: object;
};
const mockSheet = { props: {} as SheetProps };
jest.mock('@gorhom/bottom-sheet', () => {
  const { View } = jest.requireActual('react-native');
  return {
    __esModule: true,
    BottomSheetBackdrop: () => null,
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
