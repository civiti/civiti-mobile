import AsyncStorage from '@react-native-async-storage/async-storage';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Alert, type AlertButton } from 'react-native';

import CreateStep3 from '@/app/(tabs)/create/details';
import { Localization } from '@/constants/localization';
import { apiClient } from '@/services/api-client';
import { hasAiTextConsent, withdrawAiTextConsent } from '@/utils/ai-consent';

jest.mock('expo-router', () => ({ router: { back: jest.fn(), push: jest.fn() } }));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('@/services/api-client', () => ({ apiClient: jest.fn() }));
jest.mock('@/components/location-preview', () => ({ LocationPreview: () => null }));
let mockUser = { id: 'ana' };
jest.mock('@/store/auth-context', () => ({ useAuth: () => ({ user: mockUser }) }));
const mockWizard = {
  title: 'Groapă',
  description: 'O groapă mare în mijlocul drumului, chiar lângă trecerea de pietoni.',
  desiredOutcome: '',
  communityImpact: '',
  address: 'Strada Reșița 14',
  category: 'Infrastructure',
  setDescription: jest.fn(),
  setDesiredOutcome: jest.fn(),
  setCommunityImpact: jest.fn(),
  setLastCompletedStep: jest.fn(),
};
jest.mock('@/store/wizard-context', () => ({ useWizard: () => mockWizard }));

const text = Localization.aiConsent;
const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);

async function pressEnhance() {
  await render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { mutations: { gcTime: Infinity } } })}>
      <CreateStep3 />
    </QueryClientProvider>,
  );
  await fireEvent.press(screen.getByText(Localization.wizard.enhanceWithAI));
}

async function answer(label: string) {
  await waitFor(() => expect(alert).toHaveBeenLastCalledWith(text.title, text.message, expect.anything(), expect.anything()));
  const buttons = alert.mock.lastCall?.[2] as AlertButton[];
  await act(async () => buttons.find((b) => b.text === label)?.onPress?.());
}

beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
  mockUser = { id: 'ana' };
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  jest.mocked(apiClient).mockResolvedValue({ enhancedDescription: 'Text nou', usedOriginalText: false });
});

it('sends nothing to the AI before the person agrees', async () => {
  await pressEnhance();
  await answer(text.decline);

  expect(apiClient).not.toHaveBeenCalled();
  expect(await hasAiTextConsent('ana')).toBe(false);
});

it('sends the text once the person agrees, and does not ask again', async () => {
  await pressEnhance();
  await answer(text.accept);
  await waitFor(() => expect(mockWizard.setDescription).toHaveBeenCalledWith('Text nou'));

  alert.mockClear();
  await fireEvent.press(screen.getByText(Localization.wizard.enhanceWithAI));
  await waitFor(() => expect(apiClient).toHaveBeenCalledTimes(2));
  expect(alert).not.toHaveBeenCalled();
});

it('asks the next person on the same phone, and again after a withdrawal', async () => {
  await pressEnhance();
  await answer(text.accept);
  expect(await hasAiTextConsent('ana')).toBe(true);
  expect(await hasAiTextConsent('dan')).toBe(false);

  await withdrawAiTextConsent('ana');
  expect(await hasAiTextConsent('ana')).toBe(false);
});

it('explains a failure in Romanian', async () => {
  jest.mocked(apiClient).mockResolvedValue({ usedOriginalText: true, warning: 'AI request timed out.' });
  await pressEnhance();
  await answer(text.accept);

  await waitFor(() => expect(alert).toHaveBeenLastCalledWith(Localization.wizard.enhanceFailed));
});
