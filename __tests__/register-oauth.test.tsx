import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';

import RegisterScreen from '@/app/(auth)/register';
import { Localization } from '@/constants/localization';
import { performOAuthSignIn } from '@/services/auth';

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), back: jest.fn(), replace: jest.fn() },
  useLocalSearchParams: () => ({}),
}));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('@/services/auth', () => ({
  performOAuthSignIn: jest.fn(),
  signOut: jest.fn(),
  signUp: jest.fn(),
}));
// The sheet always shows its content here.
jest.mock('@/components/ui/bottom-sheet', () => ({
  ThemedBottomSheet: ({ children }: { children: React.ReactNode }) => children,
}));

const text = Localization.register;
const signInAs = async (fullName: string | undefined, typedName?: string) => {
  jest
    .mocked(performOAuthSignIn)
    .mockResolvedValue({ data: { user: { user_metadata: { full_name: fullName } } }, error: null } as never);
  await render(<RegisterScreen />);
  if (typedName) await fireEvent.changeText(screen.getByLabelText(text.displayNameLabel), typedName);
  await fireEvent.press(screen.getByText(Localization.auth.googleSignIn));
  await act(async () => undefined);
  await fireEvent.press(screen.getByRole('button', { name: text.termsPromptAccept }));
};
beforeEach(() => jest.clearAllMocks());

it.each([
  ['the name of the account', 'Ana Pop', undefined, 'Ana Pop'],
  ['the typed name', 'Ana Pop', 'Ani', 'Ani'],
])('continues with %s', async (_name, accountName, typedName, expected) => {
  await signInAs(accountName, typedName);
  expect(router.push).toHaveBeenCalledWith({
    pathname: '/register-profile',
    params: { displayName: expected, next: undefined },
  });
});

it('asks for a name when the account has none', async () => {
  await signInAs(undefined);
  expect(screen.getByText(text.errors.displayNameRequired)).toBeTruthy();
  expect(router.push).not.toHaveBeenCalled();
});
