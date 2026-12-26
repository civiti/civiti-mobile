import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';

import ResetPasswordScreen from '@/app/(auth)/reset-password';
import { Localization } from '@/constants/localization';
import { signInWithResetCode, updatePassword } from '@/services/auth';

let mockParams: { code?: string } = {};
jest.mock('expo-router', () => ({
  router: { dismissTo: jest.fn(), replace: jest.fn() },
  useLocalSearchParams: () => mockParams,
}));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('@/services/auth', () => ({ signInWithResetCode: jest.fn(), updatePassword: jest.fn() }));

const text = Localization.resetPassword;
const openLink = async (code: string | undefined, error: object | null = null, isReset = !error) => {
  mockParams = { code };
  jest.mocked(signInWithResetCode).mockResolvedValue({ error, isReset } as never);
  await render(<ResetPasswordScreen />);
  await act(async () => undefined);
};
const choose = async (password: string, error: object | null = null) => {
  jest.mocked(updatePassword).mockResolvedValue({ data: {}, error } as never);
  await fireEvent.changeText(screen.getByLabelText(text.newPasswordLabel), password);
  await fireEvent.changeText(screen.getByLabelText(text.confirmPasswordLabel), password);
  await fireEvent.press(screen.getByText(text.submitButton));
  await act(async () => undefined);
};
beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
});

it('changes the password with the code from the email, which it uses once', async () => {
  await openLink('code-1');
  await screen.rerender(<ResetPasswordScreen />);
  await choose('parola-noua');
  expect(signInWithResetCode).toHaveBeenCalledTimes(1);
  expect(signInWithResetCode).toHaveBeenCalledWith('code-1');
  expect(updatePassword).toHaveBeenCalledWith('parola-noua');

  await fireEvent.press(screen.getByText(text.continue));
  expect(router.dismissTo).toHaveBeenCalledWith('/');
});

it('asks for another password when it is the old one', async () => {
  await openLink('code-1');
  await choose('parola-veche', { code: 'same_password', message: 'New password should be different' });
  expect(screen.getByText(text.errors.samePassword)).toBeTruthy();
});

it.each<[string, string | undefined]>([
  ['Supabase refuses the code', 'used-code'],
  ['the link has expired and brings no code', undefined],
])('offers a new link when %s', async (_name, code) => {
  await openLink(code, { message: 'invalid' });
  expect(screen.getByText(text.invalidLink)).toBeTruthy();
  expect(screen.queryByLabelText(text.newPasswordLabel)).toBeNull();
  await fireEvent.press(screen.getByText(text.requestNewLink));
  expect(router.replace).toHaveBeenCalledWith('/forgot-password');
});

it('keeps the form when the used link is opened again', async () => {
  await openLink('code-1');
  await fireEvent.changeText(screen.getByLabelText(text.newPasswordLabel), 'parola-noua');
  mockParams = {};
  await screen.rerender(<ResetPasswordScreen />);
  expect(screen.queryByText(text.invalidLink)).toBeNull();
  expect(screen.getByLabelText(text.newPasswordLabel).props.value).toBe('parola-noua');
});

it('goes home without a form when there is no password to choose', async () => {
  await openLink('code-1', null, false);
  expect(router.dismissTo).toHaveBeenCalledWith('/');
  expect(screen.queryByLabelText(text.newPasswordLabel)).toBeNull();
  expect(screen.queryByText(text.invalidLink)).toBeNull();
});
