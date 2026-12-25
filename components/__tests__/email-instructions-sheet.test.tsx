import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { createRef, useImperativeHandle, type ReactNode, type Ref } from 'react';

import { EmailInstructionsSheet, type EmailInstructionsSheetRef } from '@/components/email-instructions-sheet';
import { Localization } from '@/constants/localization';

type SheetProps = { ref: Ref<object>; onClose?: () => void; children: ReactNode };
const mockSheet = { close: () => undefined as void };
// Like the library when a sheet is closed while it is still opening: only onClose is called.
jest.mock('@/components/ui/bottom-sheet', () => ({
  ThemedBottomSheet: function MockSheet({ ref, onClose, children }: SheetProps) {
    mockSheet.close = () => onClose?.();
    mockUseHandle(ref, () => ({ snapToIndex: jest.fn(), close: () => onClose?.() }));
    return children;
  },
}));
const mockUseHandle = useImperativeHandle;

const open = async () => {
  const sheet = createRef<EmailInstructionsSheetRef>();
  const onContinue = jest.fn();
  await render(<EmailInstructionsSheet ref={sheet} />);
  await act(() => sheet.current?.open(onContinue));
  return onContinue;
};

it('goes on to the email even when the button is tapped while the sheet is still opening', async () => {
  const onContinue = await open();
  await fireEvent.press(screen.getByText(Localization.email.instructionsContinue));
  expect(onContinue).toHaveBeenCalledTimes(1);
  await act(() => mockSheet.close());
  expect(onContinue).toHaveBeenCalledTimes(1);
});

it('opens no email when the sheet is closed in another way', async () => {
  const onContinue = await open();
  await act(() => mockSheet.close());
  expect(onContinue).not.toHaveBeenCalled();
});
