import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { Alert } from 'react-native';

import IssueDetailScreen from '@/app/issues/[id]';
import { Localization } from '@/constants/localization';
import { apiClient } from '@/services/api-client';

const mockOpenInstructions = jest.fn();
jest.mock('expo-router', () => ({
  useRouter: () => ({ back: jest.fn(), push: jest.fn() }),
  useLocalSearchParams: () => ({ id: 'issue-1' }),
}));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('@/services/api-client', () => ({ apiClient: jest.fn() }));
jest.mock('@/store/auth-context', () => ({
  useAuth: () => ({ user: { id: 'ana' }, session: {}, requireAuth: (go: () => void) => go() }),
}));
jest.mock('@/components/email-instructions-sheet', () => {
  const { useImperativeHandle } = jest.requireActual('react');
  return {
    EmailInstructionsSheet: ({ ref }: { ref: React.Ref<object> }) => {
      useImperativeHandle(ref, () => ({ open: mockOpenInstructions }));
      return null;
    },
  };
});
jest.mock('@/components/email-prompt', () => ({ EmailPrompt: () => null }));
jest.mock('@/components/report-sheet', () => ({ ReportSheet: () => null }));
jest.mock('@/components/vote-button', () => ({ VoteButton: () => null }));
jest.mock('@/components/photo-gallery', () => ({ PhotoGallery: () => null }));
jest.mock('@/components/location-preview', () => ({ LocationPreview: () => null }));
jest.mock('@/components/loading-skeleton', () => ({
  LoadingSkeleton: () => null,
  SkeletonBlock: () => null,
}));

/** Opens the report as the server sends it, with a status in lower case, and taps the button. */
async function sendEmailFor(status: string) {
  jest.mocked(apiClient).mockImplementation(async (path) =>
    String(path).endsWith('/comments')
      ? { items: [], totalItems: 0, page: 1, pageSize: 20, totalPages: 0 }
      : {
          id: 'issue-1',
          title: 'Groapă în asfalt',
          description: 'O groapă mare.',
          category: 'infrastructure',
          urgency: 'high',
          status,
          address: 'Strada Test 1',
          district: 'Sector 2',
          communityVotes: 0,
          emailsSent: 0,
          createdAt: '2026-12-01T08:00:00Z',
          updatedAt: '2026-12-01T08:00:00Z',
          photos: [],
          authorities: [{ authorityId: 'a1', name: 'Primăria', email: 'p@x.ro', isPredefined: true }],
          user: { id: 'ana', name: 'Ana', photoUrl: null },
        },
  );
  await render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { gcTime: Infinity } } })}>
      <IssueDetailScreen />
    </QueryClientProvider>,
  );
  await fireEvent.press(await screen.findByText(Localization.authority.sendEmail));
}

const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
beforeEach(() => jest.clearAllMocks());

it('opens the petition for an active report', async () => {
  await sendEmailFor('active');
  expect(mockOpenInstructions).toHaveBeenCalledTimes(1);
  expect(alert).not.toHaveBeenCalled();
});

it.each(['underReview', 'rejected', 'cancelled'])('sends none while the report is %s', async (status) => {
  await sendEmailFor(status);
  expect(alert).toHaveBeenCalledWith(Localization.email.onlyActive);
  expect(mockOpenInstructions).not.toHaveBeenCalled();
});
