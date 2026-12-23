import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Alert, type AlertButton } from 'react-native';

import SettingsScreen from '@/app/settings';
import { Localization } from '@/constants/localization';
import { apiClient } from '@/services/api-client';
import { ApiError } from '@/services/errors';
import { clearStoredPushToken } from '@/services/notifications';

const mockSignOut = jest.fn(async () => ({ error: null }));
const mockReplace = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ back: jest.fn(), replace: mockReplace }) }));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('@/store/auth-context', () => ({ useAuth: () => ({ signOut: mockSignOut }) }));
const mockProfile = { data: { displayName: 'Ana' }, isLoading: false, isError: false };
jest.mock('@/hooks/use-profile', () => ({ useProfile: () => mockProfile }));
jest.mock('@/components/loading-skeleton', () => ({ LoadingSkeleton: () => null }));
jest.mock('@/services/api-client', () => ({ apiClient: jest.fn() }));
jest.mock('@/services/notifications', () => ({ clearStoredPushToken: jest.fn(async () => undefined) }));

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
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
});

it('deletes the account, then clears this phone', async () => {
  jest.mocked(apiClient).mockResolvedValue(undefined);
  await confirmDeletion();

  await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/'));
  expect(apiClient).toHaveBeenCalledWith('/user/account/delete', {
    method: 'POST',
    body: { confirmation: 'DELETE' },
  });
  expect(clearStoredPushToken).toHaveBeenCalled();
  expect(mockSignOut).toHaveBeenCalledWith({ scope: 'local' });
});

it('keeps notifications and the session when the deletion fails', async () => {
  jest.mocked(apiClient).mockRejectedValue(new ApiError(500, 'boom'));
  await confirmDeletion();

  await waitFor(() => expect(alert).toHaveBeenLastCalledWith(text.deleteFailed));
  expect(clearStoredPushToken).not.toHaveBeenCalled();
  expect(mockSignOut).not.toHaveBeenCalled();
});
