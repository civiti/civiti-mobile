import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Alert, AppState, type AlertButton } from 'react-native';

import IssueDetailScreen from '@/app/issues/[id]';
import { Localization } from '@/constants/localization';
import { apiClient } from '@/services/api-client';
import { ApiError, NetworkError } from '@/services/errors';
import {
  chooseMailRoute,
  ComposerUnavailableError,
  EmailSendError,
  openEmail,
  type MailRoute,
} from '@/utils/compose-email';
import { canSaveToGallery } from '@/utils/gallery-photos';
import { PetitionPhotosError, preparePetition } from '@/utils/prepare-petition';

const mockOpenInstructions = jest.fn();
const mockAskIfSent = jest.fn();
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
jest.mock('@/components/email-prompt', () => {
  const { useImperativeHandle } = jest.requireActual('react');
  return {
    EmailPrompt: ({ ref }: { ref: React.Ref<object> }) => {
      useImperativeHandle(ref, () => ({ snapToIndex: mockAskIfSent, close: jest.fn() }));
      return null;
    },
  };
});
jest.mock('@/utils/compose-email', () => ({
  EmailSendError: class extends Error {},
  ComposerUnavailableError: class extends Error {},
  chooseMailRoute: jest.fn(),
  openEmail: jest.fn(),
}));
jest.mock('@/utils/gallery-photos', () => ({ canSaveToGallery: jest.fn() }));
jest.mock('@/utils/prepare-petition', () => ({
  ...jest.requireActual<typeof import('@/utils/prepare-petition')>('@/utils/prepare-petition'),
  PetitionPhotosError: class extends Error {},
  preparePetition: jest.fn(),
}));
jest.mock('@/utils/petition-photos', () => ({ isEnoughToSend: jest.fn(), preparePetitionPhotos: jest.fn() }));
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
const photos = [
  { id: 'p1', url: 'https://x/p1.jpg', description: null, isPrimary: true, createdAt: '2026-12-01T08:00:00Z' },
];
// Without an address there is nothing to attach or to save.
const photoWithoutAddress = { ...photos[0], id: 'p2', url: null, isPrimary: false };
const composer: MailRoute = { kind: 'composer' };
const gmail: MailRoute = { kind: 'link', app: { label: 'Gmail', probe: 'googlegmail://', buildUrl: () => '' } };
let client: QueryClient;
/** Opens the report as the server sends it, with a status in lower case. */
async function openReport(status: string, author = 'ana', reportPhotos = [...photos, photoWithoutAddress]) {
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
          photos: reportPhotos,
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
const petition = {
  email: { to: 'p@x.ro', subject: 'Petiție', body: 'Text' },
  attachments: ['file:///cache/petition-photos/1/p1/fotografie-1.jpg'],
  missingPhotos: 0,
};
beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(chooseMailRoute).mockResolvedValue(composer);
  jest.mocked(canSaveToGallery).mockReturnValue(true);
  jest.mocked(preparePetition).mockResolvedValue(petition);
});

it('opens the petition for an active report', async () => {
  await sendEmailFor('active');
  await waitFor(() => expect(mockOpenInstructions).toHaveBeenCalledTimes(1));
  expect(alert).not.toHaveBeenCalled();
});

it.each(['underReview', 'rejected', 'cancelled'])('sends none while the report is %s', async (status) => {
  await sendEmailFor(status);
  expect(alert).toHaveBeenCalledWith(Localization.email.onlyActive);
  expect(mockOpenInstructions).not.toHaveBeenCalled();
});

describe('after the instructions', () => {
  let becomeActive = () => undefined as void;
  const emailsCounted = () =>
    jest.mocked(apiClient).mock.calls.filter(([path]) => String(path).endsWith('/email-sent')).length;
  /** Taps "Trimite email", then the button of the instructions. */
  async function sendAndContinue() {
    jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, listener) => {
      becomeActive = () => listener('active');
      return { remove: jest.fn() } as never;
    });
    await sendEmailFor('active');
    // The instructions come after the choice of mail app.
    await waitFor(() => expect(mockOpenInstructions).toHaveBeenCalled());
    const [onContinue] = mockOpenInstructions.mock.calls.at(-1)!;
    await act(async () => onContinue());
  }
  const instructionsOptions = () => mockOpenInstructions.mock.calls.at(-1)![1];
  const afterTheDelay = () => act(() => new Promise((resolve) => setTimeout(resolve, 350)));

  it('starts fetching the photos when the instructions open, and opens the email with them', async () => {
    jest.mocked(openEmail).mockResolvedValue('not-sent');
    await sendAndContinue();

    expect(chooseMailRoute).toHaveBeenCalledWith({ photos: 1, composer: true });
    expect(preparePetition).toHaveBeenCalledTimes(1);
    expect(jest.mocked(preparePetition).mock.calls[0][0].authority.email).toBe('p@x.ro');
    expect(jest.mocked(preparePetition).mock.calls[0][0].route).toBe(composer);
    // The button of the instructions waits for the photos, and nothing is saved to the gallery.
    expect(instructionsOptions()).toEqual({ ready: jest.mocked(preparePetition).mock.results[0].value });
    expect(openEmail).toHaveBeenCalledWith(composer, petition.email, petition.attachments);
  });

  describe('with a mail app that takes no photos', () => {
    beforeEach(() => {
      jest.mocked(chooseMailRoute).mockResolvedValue(gmail);
      jest.mocked(preparePetition).mockResolvedValue({ ...petition, attachments: [] });
      jest.mocked(openEmail).mockResolvedValue('left-app');
    });

    it('offers to save the photos of the report to the gallery, and opens the app', async () => {
      await sendAndContinue();

      expect(instructionsOptions()).toEqual({ photosToSave: photos });
      expect(openEmail).toHaveBeenCalledWith(gmail, petition.email, []);
    });

    it('offers no gallery where the phone attaches the photos in any mail app', async () => {
      jest.mocked(canSaveToGallery).mockReturnValue(false);
      await sendAndContinue();

      expect(instructionsOptions()).toEqual({ photosToSave: [] });
    });
  });

  it('shows no instructions when the person cancels the choice of mail app', async () => {
    jest.mocked(chooseMailRoute).mockResolvedValue(null);
    await sendEmailFor('active');
    await act(async () => undefined);

    expect(mockOpenInstructions).not.toHaveBeenCalled();
    expect(preparePetition).not.toHaveBeenCalled();
    expect(alert).not.toHaveBeenCalled();
  });

  it('says so when the phone has no mail app at all', async () => {
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    jest.mocked(chooseMailRoute).mockRejectedValue(new Error('No mail app available'));
    await sendEmailFor('active');
    await act(async () => undefined);

    expect(alert).toHaveBeenCalledWith(Localization.email.openFailed);
    expect(mockOpenInstructions).not.toHaveBeenCalled();
  });

  it('goes on by hand when the mail sheet was promised and did not come', async () => {
    jest.mocked(chooseMailRoute).mockResolvedValueOnce(composer).mockResolvedValueOnce(gmail);
    jest.mocked(openEmail).mockRejectedValueOnce(new ComposerUnavailableError()).mockResolvedValue('left-app');
    await sendAndContinue();

    // Asked again, this time without the mail sheet, and the instructions come back for that way.
    await waitFor(() => expect(mockOpenInstructions).toHaveBeenCalledTimes(2));
    expect(jest.mocked(chooseMailRoute).mock.calls).toEqual([
      [{ photos: 1, composer: true }],
      [{ photos: 1, composer: false }],
    ]);
    expect(instructionsOptions()).toEqual({ photosToSave: photos });
    expect(alert).not.toHaveBeenCalled();

    const [onContinue] = mockOpenInstructions.mock.calls.at(-1)!;
    await act(async () => onContinue());
    expect(jest.mocked(openEmail).mock.calls.at(-1)![0]).toBe(gmail);
    expect(jest.mocked(preparePetition).mock.calls.at(-1)![0].route).toBe(gmail);
  });

  it('asks about no photos for a report that has none with an address', async () => {
    jest.mocked(chooseMailRoute).mockResolvedValue(gmail);
    await openReport('active', 'ana', [photoWithoutAddress]);
    await fireEvent.press(screen.getByText(Localization.authority.sendEmail));
    await waitFor(() => expect(mockOpenInstructions).toHaveBeenCalled());

    expect(chooseMailRoute).toHaveBeenCalledWith({ photos: 0, composer: true });
    expect(instructionsOptions()).toEqual({ photosToSave: [] });
  });

  it('counts the email that the mail sheet says was sent, without asking', async () => {
    jest.mocked(openEmail).mockResolvedValue('sent');
    await sendAndContinue();

    await waitFor(() => expect(emailsCounted()).toBe(1));
    await act(() => becomeActive());
    await afterTheDelay();
    expect(mockAskIfSent).not.toHaveBeenCalled();
  });

  it('neither counts nor asks after an email that was given up', async () => {
    jest.mocked(openEmail).mockResolvedValue('not-sent');
    await sendAndContinue();

    await act(() => becomeActive());
    await afterTheDelay();
    expect(mockAskIfSent).not.toHaveBeenCalled();
    expect(emailsCounted()).toBe(0);
  });

  it('asks when the person is back from a mail app that was opened through a link', async () => {
    jest.mocked(openEmail).mockResolvedValue('left-app');
    await sendAndContinue();

    await afterTheDelay();
    expect(mockAskIfSent).not.toHaveBeenCalled();

    await act(() => becomeActive());
    await afterTheDelay();
    expect(mockAskIfSent).toHaveBeenCalledTimes(1);
    expect(emailsCounted()).toBe(0);
  });

  it('asks at once when Android brings the person back', async () => {
    jest.mocked(openEmail).mockResolvedValue('returned');
    await sendAndContinue();

    await afterTheDelay();
    expect(mockAskIfSent).toHaveBeenCalledTimes(1);
    expect(emailsCounted()).toBe(0);
  });

  it('says so when the photos could not be made ready, and opens no email', async () => {
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    jest.mocked(preparePetition).mockRejectedValue(new PetitionPhotosError());
    await sendAndContinue();

    expect(alert).toHaveBeenCalledWith(Localization.email.photosFailed);
    expect(openEmail).not.toHaveBeenCalled();
  });

  // Without the screen's own handler, Jest fails this test for a rejection nobody handled.
  it('says nothing about photos that failed when the person gives up at the instructions', async () => {
    jest.mocked(preparePetition).mockRejectedValue(new PetitionPhotosError());
    await sendEmailFor('active');
    await waitFor(() => expect(mockOpenInstructions).toHaveBeenCalledTimes(1));
    await act(async () => undefined);

    expect(alert).not.toHaveBeenCalled();
  });

  describe('when only some photos are ready', () => {
    const buttons = () => alert.mock.calls[0][2] as AlertButton[];
    beforeEach(() => {
      jest.mocked(preparePetition).mockResolvedValue({ ...petition, missingPhotos: 3 });
      jest.mocked(openEmail).mockResolvedValue('not-sent');
    });

    it('asks before it opens an email with fewer photos', async () => {
      await sendAndContinue();

      expect(alert.mock.calls[0][0]).toBe(Localization.email.photosMissing(1, 4));
      expect(openEmail).not.toHaveBeenCalled();

      await act(async () => buttons().find((button) => button.style === 'cancel')?.onPress?.());
      expect(openEmail).not.toHaveBeenCalled();
    });

    it('opens it when the person agrees', async () => {
      await sendAndContinue();
      await act(async () =>
        buttons().find((button) => button.text === Localization.email.sendWithFewerPhotos)?.onPress?.(),
      );

      expect(openEmail).toHaveBeenCalledWith(composer, petition.email, petition.attachments);
    });
  });

  it('says that the email was not sent when the mail sheet was open and sending failed', async () => {
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    jest.mocked(openEmail).mockRejectedValue(new EmailSendError());
    await sendAndContinue();

    expect(alert).toHaveBeenCalledWith(Localization.email.sendFailed);
  });

  it('says so when no mail app opens', async () => {
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    jest.mocked(openEmail).mockRejectedValue(new Error('No mail app available'));
    await sendAndContinue();

    expect(alert).toHaveBeenCalledWith(Localization.email.openFailed);
  });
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
