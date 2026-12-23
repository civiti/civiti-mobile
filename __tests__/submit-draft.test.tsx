import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { Alert } from 'react-native';

import CreateStep5 from '@/app/(tabs)/create/review';
import { Localization } from '@/constants/localization';
import { apiClient } from '@/services/api-client';

jest.mock('expo-router', () => ({ router: { back: jest.fn(), push: jest.fn(), replace: jest.fn() } }));
jest.mock('expo-image', () => ({ Image: () => null }));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('@/services/api-client', () => ({ apiClient: jest.fn() }));
jest.mock('@/components/location-preview', () => ({ LocationPreview: () => null }));
const mockWizard = {
  title: 'Groapă',
  description: 'O groapă mare în mijlocul drumului, chiar lângă trecerea de pietoni.',
  desiredOutcome: 'Reparație',
  communityImpact: 'Pericol',
  category: 'Infrastructure',
  urgency: 'Medium',
  address: 'Strada Reșița 14',
  district: 'Sector 4',
  latitude: 44.38,
  longitude: 26.12,
  photoUrls: [],
  authorities: [] as object[],
};
jest.mock('@/store/wizard-context', () => ({ useWizard: () => mockWizard }));

const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
const authority = (n: number, email = `a${n}@exemplu.ro`) => ({
  authorityId: `id-${n}`,
  customName: `Autoritatea ${n}`,
  customEmail: email,
});

async function submitWith(authorities: object[]) {
  mockWizard.authorities = authorities;
  await render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { mutations: { gcTime: Infinity } } })}>
      <CreateStep5 />
    </QueryClientProvider>,
  );
  await fireEvent.press(screen.getByText(Localization.actions.submitIssue));
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(apiClient).mockResolvedValue({ id: 'new' });
});

it('sends an old draft with too many authorities back to that step', async () => {
  await submitWith([1, 2, 3, 4, 5, 6].map((n) => authority(n)));

  expect(alert).toHaveBeenCalledWith(Localization.wizard.maxAuthorities(5));
  expect(router.push).toHaveBeenCalledWith('/create/authorities');
  expect(apiClient).not.toHaveBeenCalled();
});

it('does the same when two authorities share an email address', async () => {
  await submitWith([
    { authorityId: null, customName: 'A', customEmail: 'Contact@exemplu.ro' },
    { authorityId: null, customName: 'B', customEmail: 'contact@exemplu.ro ' },
  ]);

  expect(alert).toHaveBeenCalledWith(Localization.wizard.duplicateAuthorities);
  expect(apiClient).not.toHaveBeenCalled();
});

it('submits a valid choice', async () => {
  await submitWith([authority(1), authority(2)]);

  await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/create/success'));
});
