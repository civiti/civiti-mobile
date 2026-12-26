import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { createRef, useImperativeHandle, type ReactNode, type Ref } from 'react';

import { EmailInstructionsSheet, type EmailInstructionsSheetRef } from '@/components/email-instructions-sheet';
import { Localization } from '@/constants/localization';

type SheetProps = { ref: Ref<object>; onClose?: () => void; onClosing?: () => void; children: ReactNode };
const mockSheet = { close: () => undefined as void, startClosing: () => undefined as void };
// Like the library when a sheet is closed while it is still opening: only onClose is called.
jest.mock('@/components/ui/bottom-sheet', () => ({
  ThemedBottomSheet: function MockSheet({ ref, onClose, onClosing, children }: SheetProps) {
    mockSheet.close = () => onClose?.();
    // A swipe down: the sheet slides shut for a while before onClose.
    mockSheet.startClosing = () => onClosing?.();
    mockUseHandle(ref, () => ({ snapToIndex: jest.fn(), close: () => onClose?.() }));
    return children;
  },
}));
const mockUseHandle = useImperativeHandle;

const open = async (ready?: Promise<unknown>) => {
  const sheet = createRef<EmailInstructionsSheetRef>();
  const onContinue = jest.fn();
  await render(<EmailInstructionsSheet ref={sheet} />);
  await act(() => sheet.current?.open(onContinue, ready));
  return onContinue;
};
const pressContinue = () =>
  fireEvent.press(screen.getByRole('button', { name: Localization.email.instructionsContinue }));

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

describe('while the photos are being fetched', () => {
  it.each(['is ready', 'has failed'])('waits, and goes on when the petition %s', async (end) => {
    let settle = () => undefined as void;
    const ready = new Promise<void>((resolve, reject) => {
      settle = end === 'is ready' ? resolve : () => reject(new Error('no photos'));
    });
    const onContinue = await open(ready);

    await pressContinue();
    expect(onContinue).not.toHaveBeenCalled();
    expect(screen.getByText(Localization.email.preparingPhotos)).toBeTruthy();
    expect(screen.getByRole('button', { name: Localization.email.instructionsContinue })).toBeDisabled();

    await act(async () => settle());
    expect(onContinue).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(Localization.email.preparingPhotos)).toBeNull();
  });

  it('opens no email when the sheet is closed before they are ready', async () => {
    let settle = () => undefined as void;
    const onContinue = await open(new Promise<void>((resolve) => (settle = resolve)));

    await pressContinue();
    await act(() => mockSheet.close());
    await act(async () => settle());

    expect(onContinue).not.toHaveBeenCalled();
    expect(screen.queryByText(Localization.email.preparingPhotos)).toBeNull();
  });

  it('opens no email when they become ready while the sheet slides shut', async () => {
    let settle = () => undefined as void;
    const onContinue = await open(new Promise<void>((resolve) => (settle = resolve)));

    await pressContinue();
    await act(() => mockSheet.startClosing());
    await act(async () => settle());
    await act(() => mockSheet.close());

    expect(onContinue).not.toHaveBeenCalled();
  });

  it('lets the button be tapped again when the sheet is pulled back up', async () => {
    let settle = () => undefined as void;
    const onContinue = await open(new Promise<void>((resolve) => (settle = resolve)));

    await pressContinue();
    await act(() => mockSheet.startClosing());
    expect(screen.getByRole('button', { name: Localization.email.instructionsContinue })).toBeEnabled();

    await pressContinue();
    await act(async () => settle());
    expect(onContinue).toHaveBeenCalledTimes(1);
  });

  it('goes on at once when they are ready before the button is tapped', async () => {
    const onContinue = await open(Promise.resolve());
    await pressContinue();
    await act(async () => undefined);
    expect(onContinue).toHaveBeenCalledTimes(1);
  });
});
