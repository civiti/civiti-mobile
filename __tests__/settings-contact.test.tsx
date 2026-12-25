import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Alert, Linking } from 'react-native';

import SettingsScreen from '@/app/settings';
import { CONTACT_EMAIL } from '@/constants/api';
import { Localization } from '@/constants/localization';

jest.mock('expo-router', () => ({ useRouter: () => ({ back: jest.fn(), push: jest.fn() }) }));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('@tanstack/react-query', () => ({
  ...jest.requireActual('@tanstack/react-query'),
  useMutation: () => ({ mutate: jest.fn(), isPending: false }),
  useQueryClient: () => ({}),
}));
jest.mock('@/store/auth-context', () => ({ useAuth: () => ({ signOut: jest.fn(), user: { id: 'ana', app_metadata: {} } }) }));
jest.mock('expo-apple-authentication', () => ({ signInAsync: jest.fn() }));
const mockProfile = { data: { displayName: 'Ana' }, isLoading: false, isError: false };
jest.mock('@/hooks/use-profile', () => ({ useProfile: () => mockProfile }));
jest.mock('@/components/loading-skeleton', () => ({ LoadingSkeleton: () => null }));
jest.mock('@/services/api-client', () => ({ apiClient: jest.fn() }));
jest.mock('@/services/notifications', () => ({ clearStoredPushToken: jest.fn() }));
jest.mock('@/store/issue-draft-context', () => ({ deleteSavedDraft: jest.fn() }));

const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);

it('shows the contact address and opens an email to it', async () => {
  const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
  await render(<SettingsScreen />);
  await fireEvent.press(screen.getByText(CONTACT_EMAIL));
  expect(openURL).toHaveBeenCalledWith(`mailto:${CONTACT_EMAIL}`);
  expect(alert).not.toHaveBeenCalled();
});

it('gives the address when the phone has no email app', async () => {
  jest.spyOn(Linking, 'openURL').mockRejectedValue(new Error('No app'));
  await render(<SettingsScreen />);
  await fireEvent.press(screen.getByText(CONTACT_EMAIL));
  await waitFor(() =>
    expect(alert).toHaveBeenCalledWith(Localization.settings.contactFailed(CONTACT_EMAIL)),
  );
});
