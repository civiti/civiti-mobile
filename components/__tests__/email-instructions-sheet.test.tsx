import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { createRef, useImperativeHandle, type ReactNode, type Ref } from 'react';

import { EmailInstructionsSheet, type EmailInstructionsSheetRef } from '@/components/email-instructions-sheet';
import { Localization } from '@/constants/localization';
import {
  countPhotosInGallery,
  GalleryPermissionError,
  getRunningSave,
  savePhotosToGallery,
} from '@/utils/gallery-photos';
import { Linking } from 'react-native';

jest.mock('@/utils/gallery-photos', () => ({
  GalleryPermissionError: class extends Error {},
  countPhotosInGallery: jest.fn(),
  getRunningSave: jest.fn(),
  savePhotosToGallery: jest.fn(),
}));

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

type Options = Parameters<EmailInstructionsSheetRef['open']>[1];
const sheet = createRef<EmailInstructionsSheetRef>();
const openWith = async (options?: Options) => {
  const onContinue = jest.fn();
  if (!sheet.current) await render(<EmailInstructionsSheet ref={sheet} />);
  await act(async () => sheet.current?.open(onContinue, options));
  return onContinue;
};
const open = (ready?: Promise<unknown>) => openWith(ready && { ready });

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(countPhotosInGallery).mockResolvedValue(0);
  jest.mocked(getRunningSave).mockReturnValue(null);
});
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

describe('for a mail app that takes no photos from Civiti', () => {
  const text = Localization.email;
  const photo = (id: string) => ({ id, url: `https://x/${id}.jpg`, description: null, isPrimary: false, createdAt: '' });
  const photos = [photo('p1'), photo('p2'), photo('p3')];
  const saveButton = () => screen.getByRole('button', { name: text.savePhotos(3) });

  it('says nothing about photos when there are none to save', async () => {
    await openWith({ photosToSave: [] });

    expect(screen.queryByText(text.manualPhotos(1))).toBeNull();
    expect(screen.queryByText(text.manualPhotos(3))).toBeNull();
    expect(countPhotosInGallery).not.toHaveBeenCalled();
  });

  it('puts the photos in the gallery at one tap, and says so', async () => {
    jest.mocked(savePhotosToGallery).mockResolvedValue(3);
    const onContinue = await openWith({ photosToSave: photos });
    expect(screen.getByText(text.manualPhotos(3))).toBeTruthy();

    await fireEvent.press(saveButton());
    await act(async () => undefined);

    expect(savePhotosToGallery).toHaveBeenCalledWith(photos, { again: false });
    expect(screen.getByText(text.photosInGallery(3))).toBeTruthy();
    expect(screen.queryByRole('button', { name: text.savePhotos(3) })).toBeNull();
    // Saving opens no email by itself.
    expect(onContinue).not.toHaveBeenCalled();

    await pressContinue();
    expect(onContinue).toHaveBeenCalledTimes(1);
  });

  it('lets the person go on without saving', async () => {
    const onContinue = await openWith({ photosToSave: photos });
    await pressContinue();

    expect(onContinue).toHaveBeenCalledTimes(1);
    expect(savePhotosToGallery).not.toHaveBeenCalled();
  });

  it('shows that it is saving, and opens no email before the photos are there', async () => {
    let finish = (_count: number) => undefined as void;
    jest.mocked(savePhotosToGallery).mockReturnValue(new Promise((resolve) => (finish = resolve)));
    const onContinue = await openWith({ photosToSave: photos });
    const continueButton = () => screen.getByRole('button', { name: text.instructionsContinue });

    await fireEvent.press(saveButton());
    expect(saveButton()).toBeDisabled();
    // In the background the save would stop halfway, with nobody to see how it ended.
    expect(continueButton()).toBeDisabled();
    await pressContinue();
    expect(onContinue).not.toHaveBeenCalled();

    await act(async () => finish(3));
    expect(screen.getByText(text.photosInGallery(3))).toBeTruthy();
    expect(continueButton()).toBeEnabled();
  });

  it('knows the photos that are there from the petition to another authority', async () => {
    jest.mocked(countPhotosInGallery).mockResolvedValue(3);
    jest.mocked(savePhotosToGallery).mockResolvedValue(3);
    await openWith({ photosToSave: photos });

    expect(screen.getByText(text.photosInGallery(3))).toBeTruthy();
    expect(screen.queryByRole('button', { name: text.savePhotos(3) })).toBeNull();

    // They may have been deleted since.
    await fireEvent.press(screen.getByRole('button', { name: text.saveAgain }));
    await act(async () => undefined);
    expect(savePhotosToGallery).toHaveBeenCalledWith(photos, { again: true });
  });

  it('says how many are there when only some could be saved, and offers the rest again', async () => {
    jest.mocked(savePhotosToGallery).mockResolvedValue(2);
    await openWith({ photosToSave: photos });

    await fireEvent.press(saveButton());
    await act(async () => undefined);

    expect(screen.getByText(text.photosPartlyInGallery(2, 3))).toBeTruthy();
    expect(saveButton()).toBeEnabled();
  });

  it.each([
    ['none could be saved', () => jest.mocked(savePhotosToGallery).mockResolvedValue(0)],
    ['saving broke', () => jest.mocked(savePhotosToGallery).mockRejectedValue(new Error('disk full'))],
  ])('says so when %s, and offers to try again', async (_case, arrange) => {
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    arrange();
    await openWith({ photosToSave: photos });

    await fireEvent.press(saveButton());
    await act(async () => undefined);

    expect(screen.getByText(text.saveFailed(3))).toBeTruthy();
    expect(saveButton()).toBeEnabled();
  });

  it('sends the person to Settings when Civiti may not add photos', async () => {
    const openSettings = jest.spyOn(Linking, 'openSettings').mockResolvedValue();
    jest.mocked(savePhotosToGallery).mockRejectedValue(new GalleryPermissionError());
    const onContinue = await openWith({ photosToSave: photos });

    await fireEvent.press(saveButton());
    await act(async () => undefined);
    expect(screen.getByText(text.savePermissionDenied)).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: Localization.newIssue.openSettings }));
    expect(openSettings).toHaveBeenCalledTimes(1);

    // Back from Settings with a yes, the same sheet saves at one tap.
    jest.mocked(savePhotosToGallery).mockResolvedValue(3);
    await fireEvent.press(saveButton());
    await act(async () => undefined);
    expect(screen.getByText(text.photosInGallery(3))).toBeTruthy();
    expect(screen.queryByText(text.savePermissionDenied)).toBeNull();

    // The email can still be opened, with the photos attached in another way.
    await pressContinue();
    expect(onContinue).toHaveBeenCalledTimes(1);
  });

  it('starts clean for the photos of another report', async () => {
    jest.mocked(savePhotosToGallery).mockResolvedValue(3);
    await openWith({ photosToSave: photos });
    await fireEvent.press(saveButton());
    await act(async () => undefined);
    expect(screen.getByText(text.photosInGallery(3))).toBeTruthy();

    await openWith({ photosToSave: [photo('other')] });

    expect(screen.queryByText(text.photosInGallery(3))).toBeNull();
    expect(screen.getByRole('button', { name: text.savePhotos(1) })).toBeEnabled();
    expect(screen.getByText(text.manualPhotos(1))).toBeTruthy();
  });
});

describe('opened again for another report', () => {
  const text = Localization.email;
  const photo = (id: string) => ({ id, url: `https://x/${id}.jpg`, description: null, isPrimary: false, createdAt: '' });
  const first = [photo('p1'), photo('p2'), photo('p3')];
  const second = [photo('q1')];

  it('forgets that the permission was refused the last time', async () => {
    jest.mocked(savePhotosToGallery).mockRejectedValue(new GalleryPermissionError());
    await openWith({ photosToSave: first });
    await fireEvent.press(screen.getByRole('button', { name: text.savePhotos(3) }));
    await act(async () => undefined);
    expect(screen.getByText(text.savePermissionDenied)).toBeTruthy();

    // The count of the new report never answers, so only the reset can clear the screen.
    jest.mocked(countPhotosInGallery).mockReturnValue(new Promise(() => undefined));
    await openWith({ photosToSave: second });

    expect(screen.queryByText(text.savePermissionDenied)).toBeNull();
    expect(screen.queryByRole('button', { name: Localization.newIssue.openSettings })).toBeNull();
    expect(screen.getByRole('button', { name: text.savePhotos(1) })).toBeEnabled();
  });

  it('drops the answers that come late for the report before', async () => {
    let finishCount = (_count: number) => undefined as void;
    let finishSave = (_count: number) => undefined as void;
    jest.mocked(countPhotosInGallery).mockReturnValueOnce(new Promise((resolve) => (finishCount = resolve)));
    jest.mocked(savePhotosToGallery).mockReturnValueOnce(new Promise((resolve) => (finishSave = resolve)));
    await openWith({ photosToSave: first });
    await fireEvent.press(screen.getByRole('button', { name: text.savePhotos(3) }));

    await openWith({ photosToSave: second });
    await act(async () => {
      finishCount(3);
      finishSave(3);
    });

    expect(screen.queryByText(text.photosInGallery(1))).toBeNull();
    expect(screen.queryByText(text.photosInGallery(3))).toBeNull();
    expect(screen.getByRole('button', { name: text.savePhotos(1) })).toBeEnabled();
  });
});

describe('opened again while the photos are still being saved', () => {
  const text = Localization.email;
  const photo = (id: string) => ({ id, url: `https://x/${id}.jpg`, description: null, isPrimary: false, createdAt: '' });
  const photos = [photo('p1'), photo('p2'), photo('p3')];
  const continueButton = () => screen.getByRole('button', { name: text.instructionsContinue });

  it('opens no email before that save ends, and then shows what it saved', async () => {
    let finishSave = () => undefined as void;
    jest.mocked(getRunningSave).mockReturnValue(new Promise<void>((resolve) => (finishSave = resolve)));
    const onContinue = await openWith({ photosToSave: photos });

    expect(continueButton()).toBeDisabled();
    expect(screen.getByRole('button', { name: text.savePhotos(3) })).toBeDisabled();
    await pressContinue();
    expect(onContinue).not.toHaveBeenCalled();
    // Nothing is counted yet: the save has not written down what it put in the gallery.
    expect(countPhotosInGallery).not.toHaveBeenCalled();

    jest.mocked(countPhotosInGallery).mockResolvedValue(3);
    await act(async () => finishSave());

    expect(screen.getByText(text.photosInGallery(3))).toBeTruthy();
    expect(continueButton()).toBeEnabled();
    await pressContinue();
    expect(onContinue).toHaveBeenCalledTimes(1);
  });

  it('waits for it on the way that attaches the photos too', async () => {
    let finishSave = () => undefined as void;
    jest.mocked(getRunningSave).mockReturnValue(new Promise<void>((resolve) => (finishSave = resolve)));
    await openWith({ ready: Promise.resolve() });

    expect(continueButton()).toBeDisabled();
    await act(async () => finishSave());
    expect(continueButton()).toBeEnabled();
    expect(countPhotosInGallery).not.toHaveBeenCalled();
  });
});
