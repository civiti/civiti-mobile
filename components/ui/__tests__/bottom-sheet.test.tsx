import { act, render } from '@testing-library/react-native';
import * as mockReact from 'react';
import { useWindowDimensions } from 'react-native';

import { ThemedBottomSheet } from '@/components/ui/bottom-sheet';

jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: jest.fn(),
}));
const mockSheet = { mounts: 0, onChange: (_index: number) => undefined as void };
jest.mock('@gorhom/bottom-sheet', () => ({
  __esModule: true,
  BottomSheetBackdrop: () => null,
  default: function MockSheet({ onChange }: { onChange: (index: number) => void }) {
    mockReact.useEffect(() => void mockSheet.mounts++, []);
    mockSheet.onChange = onChange;
    return null;
  },
}));

it('puts a closed sheet below the new edge of a window that changed, and leaves an open one', async () => {
  const setHeight = (height: number) =>
    jest.mocked(useWindowDimensions).mockReturnValue({ width: 800, height, scale: 2, fontScale: 1 });
  const onChange = jest.fn();
  const sheet = <ThemedBottomSheet onChange={onChange}>{null}</ThemedBottomSheet>;

  setHeight(820);
  const { rerender } = await render(sheet);
  expect(mockSheet.mounts).toBe(1);

  await act(() => mockSheet.onChange(0));
  expect(onChange).toHaveBeenLastCalledWith(0);
  setHeight(1180);
  await rerender(<ThemedBottomSheet onChange={onChange}>{null}</ThemedBottomSheet>);
  expect(mockSheet.mounts).toBe(1);

  await act(() => mockSheet.onChange(-1));
  expect(mockSheet.mounts).toBe(2);
});
