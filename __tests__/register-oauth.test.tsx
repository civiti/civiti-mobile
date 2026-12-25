import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';
import { Alert } from 'react-native';

import RegisterScreen from '@/app/(auth)/register';
import { Localization } from '@/constants/localization';
import { performOAuthSignIn } from '@/services/auth';
import { NetworkError } from '@/services/errors';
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
type Names = { typed?: string; account?: string; public?: string };
const signInAndAccept = async (names: Names) => {
  // The server makes the profile of a new account, if need be with a name from the email address.
  const displayName = names.public ?? names.account ?? 'ana.pop';
  jest.mocked(getUserProfile).mockResolvedValue({ displayName, email: 'ana.pop@x.ro' } as never);
  jest
    .mocked(performOAuthSignIn)
    .mockResolvedValue({ data: { user: { user_metadata: { full_name: names.account } } }, error: null } as never);
  await render(<RegisterScreen />);
  if (names.typed) await fireEvent.changeText(screen.getByLabelText(text.displayNameLabel), names.typed);
  await fireEvent.press(screen.getByText(Localization.auth.googleSignIn));
  await act(async () => undefined);
  await accept();
};
const accept = async () => {
  await fireEvent.press(screen.getByRole('button', { name: text.termsPromptAccept }));
  await act(async () => undefined);
};
const expectToContinueAs = (displayName: string) =>
  expect(router.push).toHaveBeenCalledWith({
    pathname: '/register-profile',
    params: { displayName, next: undefined },
  });
beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
});

it.each<[string, Names, string]>([
  ['the name from Google', { account: 'Ana Pop' }, 'Ana Pop'],
  ['the typed name', { typed: 'Ani', account: 'Ana Pop', public: 'Anișoara' }, 'Ani'],
  ['the public name that an account already has', { account: 'Ana Pop', public: 'Ani' }, 'Ani'],
  ['that public name also when Apple gives none', { public: 'Ani' }, 'Ani'],
  ['the name from Google, not one from the email', { account: 'Ana Pop', public: 'ana.pop' }, 'Ana Pop'],
])('continues with %s', async (_name, names, expected) => {
  await signInAndAccept(names);
  expectToContinueAs(expected);
});

it('asks for a name when there is only the email address', async () => {
  await signInAndAccept({});
  expect(screen.getByText(text.errors.displayNameRequired)).toBeTruthy();
  expect(router.push).not.toHaveBeenCalled();
});

it('waits for the public name instead of replacing it when the profile does not load', async () => {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  await signInAndAccept({ account: 'Ana Pop', public: 'Ani' });
  jest.mocked(router.push).mockClear();

  jest.mocked(getUserProfile).mockRejectedValueOnce(new NetworkError());
  await accept();
  expect(alert).toHaveBeenCalledWith(Localization.errors.noConnection);
  expect(router.push).not.toHaveBeenCalled();

  await accept();
  expectToContinueAs('Ani');
});
