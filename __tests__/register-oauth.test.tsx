import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';

import RegisterScreen from '@/app/(auth)/register';
import { Localization } from '@/constants/localization';
import { performOAuthSignIn, signUp } from '@/services/auth';

let mockParams: { next?: string } = {};
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), back: jest.fn(), replace: jest.fn(), dismissTo: jest.fn() },
  useLocalSearchParams: () => mockParams,
}));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('@/services/auth', () => ({
  isNewAccount: jest.requireActual('@/services/auth').isNewAccount,
  performOAuthSignIn: jest.fn(),
  signOut: jest.fn(),
  signUp: jest.fn(),
}));
// The sheet always shows its content here.
jest.mock('@/components/ui/bottom-sheet', () => ({
  ThemedBottomSheet: ({ children }: { children: React.ReactNode }) => children,
}));

const text = Localization.register;
const signInAndAccept = async (name: string | undefined, secondsAfterMaking: number) => {
  const madeAt = Date.parse('2026-12-01T10:00:00Z');
  const user = {
    id: 'ana',
    created_at: new Date(madeAt).toISOString(),
    last_sign_in_at: new Date(madeAt + secondsAfterMaking * 1000).toISOString(),
    user_metadata: { full_name: name },
  };
  jest.mocked(performOAuthSignIn).mockResolvedValue({ data: { user }, error: null } as never);
  await fireEvent.press(screen.getByText(Localization.auth.googleSignIn));
  await act(async () => undefined);
  await fireEvent.press(screen.getByRole('button', { name: text.termsPromptAccept }));
  await act(async () => undefined);
};
const type = (name: string) => fireEvent.changeText(screen.getByLabelText(text.displayNameLabel), name);
const expectToContinueAs = (displayName: string) =>
  expect(router.push).toHaveBeenCalledWith({
    pathname: '/register-profile',
    params: { displayName, next: mockParams.next },
  });
beforeEach(() => {
  jest.clearAllMocks();
  mockParams = {};
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
});

describe('a new account', () => {
  it.each([
    ['the name from Google', undefined, 'Ana Pop'],
    ['the typed name', 'Ani', 'Ani'],
  ])('continues with %s', async (_name, typed, expected) => {
    await render(<RegisterScreen />);
    if (typed) await type(typed);
    await signInAndAccept('Ana Pop', 2);
    expectToContinueAs(expected);
  });

  it('asks for a name when there is none, and is still new after signing in once more', async () => {
    await render(<RegisterScreen />);
    await signInAndAccept(undefined, 2);
    expect(screen.getByText(text.errors.displayNameRequired)).toBeTruthy();
    expect(router.push).not.toHaveBeenCalled();

    await type('Ani');
    await signInAndAccept(undefined, 300);
    expectToContinueAs('Ani');
  });
});

describe('an account that already exists', () => {
  it.each([undefined, 'Ani'])('keeps what it has saved, also with the name %s typed', async (typed) => {
    await render(<RegisterScreen />);
    if (typed) await type(typed);
    await signInAndAccept('Ana Pop', 300);
    expect(router.push).not.toHaveBeenCalled();
    expect(router.dismissTo).toHaveBeenCalledWith('/');
  });

  it('goes on to the report it was signing up for', async () => {
    mockParams = { next: 'new-issue' };
    await render(<RegisterScreen />);
    await signInAndAccept('Ana Pop', 300);
    expect(router.replace).toHaveBeenCalledWith('/new-issue');
  });
});

describe('with email and password', () => {
  const register = async (identities: object[]) => {
    jest.mocked(signUp).mockResolvedValue({ data: { user: { identities }, session: null }, error: null } as never);
    await render(<RegisterScreen />);
    await fireEvent.changeText(screen.getByLabelText(text.displayNameLabel), 'Ana');
    await fireEvent.changeText(screen.getByLabelText(Localization.auth.emailLabel), 'ana@x.ro');
    await fireEvent.changeText(screen.getByLabelText(Localization.auth.passwordLabel), ' parola ');
    await fireEvent.press(screen.getByRole('checkbox'));
    await fireEvent.press(screen.getByText(text.submitButton));
    await act(async () => undefined);
  };

  it('keeps the way to signing in after the confirmation email is sent', async () => {
    await register([{}]);
    expect(signUp).toHaveBeenCalledWith('ana@x.ro', ' parola ', { display_name: 'Ana' });
    expect(screen.getByText(text.emailConfirmationSent)).toBeTruthy();
    await fireEvent.press(screen.getByText(text.login));
    expect(router.back).toHaveBeenCalled();
  });

  it('says that the address already has an account, instead of promising an email', async () => {
    await register([]);
    expect(screen.getByText(text.errors.emailAlreadyRegistered)).toBeTruthy();
    expect(screen.queryByText(text.emailConfirmationSent)).toBeNull();
  });
});
