import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import * as AppleAuthentication from 'expo-apple-authentication';
import { Alert, type AlertButton } from 'react-native';

import SettingsScreen from '@/app/settings';
import { Localization } from '@/constants/localization';
import { apiClient } from '@/services/api-client';
import { ApiError } from '@/services/errors';
import { clearStoredPushToken } from '@/services/notifications';
import { deleteSavedDraft } from '@/store/issue-draft-context';

const mockSignOut = jest.fn(async () => ({ error: null }));
const mockDismissTo = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ back: jest.fn(), dismissTo: mockDismissTo }) }));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
const ana = { id: 'ana', app_metadata: {} };
let mockUser: object | null = ana;
jest.mock('@/store/auth-context', () => ({ useAuth: () => ({ signOut: mockSignOut, user: mockUser }) }));
jest.mock('expo-apple-authentication', () => ({ signInAsync: jest.fn() }));
const mockProfile = { data: { displayName: 'Ana' }, isLoading: false, isError: false };
jest.mock('@/hooks/use-profile', () => ({ useProfile: () => mockProfile }));
jest.mock('@/components/loading-skeleton', () => ({ LoadingSkeleton: () => null }));
jest.mock('@/services/api-client', () => ({ apiClient: jest.fn() }));
jest.mock('@/services/notifications', () => ({ clearStoredPushToken: jest.fn(async () => undefined) }));
jest.mock('@/store/issue-draft-context', () => ({ deleteSavedDraft: jest.fn(async () => undefined) }));

const text = Localization.settings;
const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);

async function confirmDeletion() {
  await render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { mutations: { gcTime: Infinity } } })}>
      <SettingsScreen />
    </QueryClientProvider>,
  );
  await fireEvent.press(screen.getByText(text.deleteAccount));
  const buttons = alert.mock.lastCall?.[2] as AlertButton[];
  buttons.find((b) => b.text === text.deleteConfirmYes)?.onPress?.();
}

beforeEach(() => {
  jest.clearAllMocks();
  mockUser = ana;
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
});

it('deletes the account, then clears this phone', async () => {
  jest.mocked(apiClient).mockResolvedValue(undefined);
  await confirmDeletion();

  await waitFor(() => expect(mockDismissTo).toHaveBeenCalledWith('/'));
  expect(apiClient).toHaveBeenCalledWith('/user/account/delete', {
    method: 'POST',
    body: { confirmation: 'DELETE' },
  });
  expect(clearStoredPushToken).toHaveBeenCalled();
  expect(deleteSavedDraft).toHaveBeenCalledWith('ana');
  expect(mockSignOut).toHaveBeenCalledWith({ scope: 'local' });
  // Deleting the uploaded photos of the draft needs the session.
  const [draftOrder] = jest.mocked(deleteSavedDraft).mock.invocationCallOrder;
  expect(draftOrder).toBeLessThan(mockSignOut.mock.invocationCallOrder[0]);
});

it('keeps notifications, the session and the unfinished report when the deletion fails', async () => {
  jest.mocked(apiClient).mockRejectedValue(new ApiError(500, 'boom'));
  await confirmDeletion();

  await waitFor(() => expect(alert).toHaveBeenLastCalledWith(text.deleteFailed));
  expect(clearStoredPushToken).not.toHaveBeenCalled();
  expect(deleteSavedDraft).not.toHaveBeenCalled();
  expect(mockSignOut).not.toHaveBeenCalled();
});

describe('for someone who uses Sign in with Apple', () => {
  const signInAsync = jest.mocked(AppleAuthentication.signInAsync);
  beforeEach(() => {
    mockUser = { ...ana, app_metadata: { providers: ['email', 'apple'] } };
    jest.mocked(apiClient).mockResolvedValue(undefined);
  });

  it('sends the code of a new Apple sign-in', async () => {
    signInAsync.mockResolvedValue({ authorizationCode: 'code' } as never);
    await confirmDeletion();

    await waitFor(() => expect(mockDismissTo).toHaveBeenCalledWith('/'));
    expect(alert.mock.lastCall?.[1]).toContain(text.deleteConfirmApple);
    expect(jest.mocked(apiClient).mock.lastCall?.[1]?.body).toEqual({
      confirmation: 'DELETE',
      appleAuthorizationCode: 'code',
    });
  });

  it('still deletes the account when Apple cannot answer', async () => {
    signInAsync.mockRejectedValue(new Error('unavailable'));
    await confirmDeletion();

    await waitFor(() => expect(mockDismissTo).toHaveBeenCalledWith('/'));
    expect(jest.mocked(apiClient).mock.lastCall?.[1]?.body).toEqual({ confirmation: 'DELETE' });
  });

  it('deletes nothing when the user closes the Apple dialog', async () => {
    signInAsync.mockRejectedValue({ code: 'ERR_REQUEST_CANCELED' });
    await confirmDeletion();

    await waitFor(() => expect(signInAsync).toHaveBeenCalled());
    await waitFor(() => expect(screen.getByText(text.deleteAccount)).toBeTruthy());
    expect(apiClient).not.toHaveBeenCalled();
    expect(mockSignOut).not.toHaveBeenCalled();
  });
});
