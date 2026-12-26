import { act, fireEvent, render, screen } from '@testing-library/react-native';

import ForgotPasswordScreen from '@/app/(auth)/forgot-password';
import { Localization } from '@/constants/localization';
import { resetPassword } from '@/services/auth';

jest.mock('expo-router', () => ({ router: { back: jest.fn() } }));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('@/services/auth', () => ({ resetPassword: jest.fn() }));

const text = Localization.auth;
/** Opens the screen anew, as after going back, and asks for a link. */
const askFor = async (email: string, error: object | null = null) => {
  jest.mocked(resetPassword).mockResolvedValue({ data: {}, error } as never);
  await render(<ForgotPasswordScreen />);
  await fireEvent.changeText(screen.getByLabelText(text.emailLabel), email);
  await fireEvent.press(screen.getByText(text.forgotPasswordSubmit));
  await act(async () => undefined);
};
beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
});

it('does not ask twice within a minute, because that would break the first link', async () => {
  const now = jest.spyOn(Date, 'now').mockReturnValue(1_000_000);
  await askFor('ana@x.ro');
  expect(screen.getByText(text.forgotPasswordSuccess)).toBeTruthy();
  await screen.unmount();

  now.mockReturnValue(1_059_000);
  await askFor('ana@x.ro');
  expect(resetPassword).toHaveBeenCalledTimes(1);
  expect(screen.getByText(text.forgotPasswordAlreadySent)).toBeTruthy();
  await screen.unmount();

  now.mockReturnValue(1_061_000);
  await askFor('ana@x.ro');
  expect(resetPassword).toHaveBeenCalledTimes(2);
});

it('says why no email was sent', async () => {
  await askFor('ion@x.ro', { status: 429, message: 'after 30 seconds' });
  expect(screen.getByText(Localization.errors.tooManyRequests)).toBeTruthy();
});
