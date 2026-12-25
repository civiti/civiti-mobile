import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Alert, type AlertButton } from 'react-native';

import IssueDetailScreen from '@/app/issues/[id]';
import { Localization } from '@/constants/localization';
import { apiClient } from '@/services/api-client';
import { ApiError, NetworkError } from '@/services/errors';

const mockOpenInstructions = jest.fn();
const mockBack = jest.fn();
const mockRouter = { back: mockBack, push: jest.fn() };
jest.mock('expo-router', () => ({
  useRouter: () => mockRouter,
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

const comment = {
  id: 'c1',
  issueId: 'issue-1',
  content: 'Și la mine.',
  helpfulCount: 0,
  createdAt: '2026-12-01T08:00:00Z',
  updatedAt: '2026-12-01T08:00:00Z',
  parentCommentId: null,
  user: { id: 'ion', displayName: 'Ion' },
};
let client: QueryClient;
/** Opens the report as the server sends it, with a status in lower case. */
async function openReport(status: string, author = 'ana') {
  jest.mocked(apiClient).mockImplementation(async (path) =>
    String(path).endsWith('/comments')
      ? { items: [comment], totalItems: 1, page: 1, pageSize: 20, totalPages: 1 }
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
          user: { id: author, name: 'Autor', photoUrl: null },
        },
  );
  client = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity, retry: false }, mutations: { gcTime: Infinity } } });
  await render(
    <QueryClientProvider client={client}>
      <IssueDetailScreen />
    </QueryClientProvider>,
  );
  await screen.findByText(Localization.authority.sendEmail);
}
async function sendEmailFor(status: string) {
  await openReport(status);
  await fireEvent.press(screen.getByText(Localization.authority.sendEmail));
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

const refreshWith = (error: Error) =>
  act(async () => {
    jest.mocked(apiClient).mockRejectedValue(error);
    await client.refetchQueries({ queryKey: ['issues', 'detail', 'issue-1'] });
    // The screen hears about it a moment later.
    await new Promise((resolve) => setTimeout(resolve, 20));
  });

it('stays on screen when it cannot be loaded again', async () => {
  await openReport('active');
  await refreshWith(new NetworkError());
  expect(client.getQueryState(['issues', 'detail', 'issue-1'])?.status).toBe('error');
  expect(screen.getByText('O groapă mare.')).toBeTruthy();
});

it('goes away, with its petition, when the server no longer shows it', async () => {
  await openReport('active');
  await refreshWith(new ApiError(404, ''));
  expect(screen.getByText(Localization.errors.notFound)).toBeTruthy();
  expect(screen.queryByText(Localization.authority.sendEmail)).toBeNull();
});

it.each<[string, string, number]>([
  ['closes the report when its author is blocked, because the server hides it then', 'ion', 1],
  ['stays open when someone who only commented is blocked', 'ana', 0],
])('%s', async (_name, author, timesBack) => {
  const text = Localization.blockedUsers;
  await openReport('active', author);
  await fireEvent.press(await screen.findByLabelText(text.blockAction));
  const buttons = alert.mock.lastCall?.[2] as AlertButton[];
  await act(async () => buttons.find((b) => b.text === text.blockConfirmYes)?.onPress?.());
  await waitFor(() => expect(alert).toHaveBeenLastCalledWith(text.blockSuccess));
  expect(mockBack).toHaveBeenCalledTimes(timesBack);
});
