import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';

import RegisterScreen from '@/app/(auth)/register';
import { Localization } from '@/constants/localization';
import { performOAuthSignIn } from '@/services/auth';
import { getUserProfile } from '@/services/user';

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
jest.mock('@/services/user', () => ({ getUserProfile: jest.fn() }));
// The sheet always shows its content here.
jest.mock('@/components/ui/bottom-sheet', () => ({
  ThemedBottomSheet: ({ children }: { children: React.ReactNode }) => children,
}));

const text = Localization.register;
/** The server makes the profile of a new account with the name from Google or Apple. */
const signInAs = async (fullName: string | undefined, typedName?: string, publicName = fullName) => {
  jest.mocked(getUserProfile).mockResolvedValue({ displayName: publicName } as never);
  jest
    .mocked(performOAuthSignIn)
    .mockResolvedValue({ data: { user: { user_metadata: { full_name: fullName } } }, error: null } as never);
  await render(<RegisterScreen />);
  if (typedName) await fireEvent.changeText(screen.getByLabelText(text.displayNameLabel), typedName);
  await fireEvent.press(screen.getByText(Localization.auth.googleSignIn));
  await act(async () => undefined);
  await fireEvent.press(screen.getByRole('button', { name: text.termsPromptAccept }));
  await act(async () => undefined);
};
beforeEach(() => jest.clearAllMocks());

it.each([
  ['the name from Google', undefined, undefined, 'Ana Pop'],
  ['the typed name', 'Ani', 'Anișoara', 'Ani'],
  ['the public name that an existing account already has', undefined, 'Ani', 'Ani'],
])('continues with %s', async (_name, typedName, publicName, expected) => {
  await signInAs('Ana Pop', typedName, publicName);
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
