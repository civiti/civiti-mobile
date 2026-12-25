import { act, render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { ThemedBottomSheet } from '@/components/ui/bottom-sheet';

type SheetProps = {
  onAnimate: (from: number, to: number) => void;
  onClose: () => void;
  containerStyle: object;
};
const mockSheet = { props: {} as SheetProps };
jest.mock('@gorhom/bottom-sheet', () => {
  const { View } = jest.requireActual('react-native');
  return {
    __esModule: true,
    BottomSheetBackdrop: () => null,
    default: function MockSheet(props: SheetProps) {
      mockSheet.props = props;
      return <View testID="sheet" style={props.containerStyle} />;
    },
  };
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
