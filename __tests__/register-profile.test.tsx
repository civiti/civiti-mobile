import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';

import RegisterProfileScreen from '@/app/(auth)/register-profile';
import { Localization } from '@/constants/localization';
import { createUserProfile } from '@/services/user';

jest.mock('expo-router', () => ({
  router: { dismissTo: jest.fn(), replace: jest.fn() },
  useLocalSearchParams: () => ({ displayName: 'Ani' }),
}));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('@/services/user', () => ({ createUserProfile: jest.fn(async () => ({})) }));

it('loads the profile again after saving the name, because Profil may show the one before', async () => {
  const client = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity } } });
  client.setQueryData(['user', 'profile'], { displayName: 'ana.pop' });
  await render(
    <QueryClientProvider client={client}>
      <RegisterProfileScreen />
    </QueryClientProvider>,
  );
  await fireEvent.press(screen.getByText(Localization.register.skipButton));
  await act(async () => undefined);
  expect(createUserProfile).toHaveBeenCalledWith({ displayName: 'Ani' });
  expect(client.getQueryState(['user', 'profile'])?.isInvalidated).toBe(true);
  expect(router.dismissTo).toHaveBeenCalledWith('/');
});
