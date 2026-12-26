import * as MailComposer from 'expo-mail-composer';
import { ActionSheetIOS, Linking, Platform } from 'react-native';

import appConfig from '@/app.config';
import { buildMailtoUrl, canAttachFiles, composeEmail, EmailSendError, IOS_MAIL_APPS } from '@/utils/compose-email';

jest.mock('expo-mail-composer', () => ({
  MailComposerStatus: { CANCELLED: 'cancelled', SAVED: 'saved', SENT: 'sent', UNDETERMINED: 'undetermined' },
  isAvailableAsync: jest.fn(),
  composeAsync: jest.fn(),
}));

const email = {
  to: 'sesizari@ps1.ro',
  subject: 'Groapă & trotuar #3',
  body: 'Bună ziua,\nStrada "Căderea Bastiliei" 100% blocată? Da & nu.',
};

function mockInstalled(...schemes: string[]) {
  jest
    .spyOn(Linking, 'canOpenURL')
    .mockImplementation(async (url) => schemes.some((scheme) => url.startsWith(scheme)));
}

const photos = ['file:///cache/petition-photos/1/p1/fotografie-1.jpg', 'file:///cache/petition-photos/1/p2/fotografie-2.jpg'];
const composerAnswers = (status: string) =>
  jest.mocked(MailComposer.composeAsync).mockResolvedValue({ status } as MailComposer.MailComposerResult);
const onPlatform = (os: typeof Platform.OS) => jest.replaceProperty(Platform, 'OS', os);

let openURL: jest.SpyInstance;

beforeEach(() => {
  jest.clearAllMocks();
  openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined as never);
  jest.mocked(MailComposer.isAvailableAsync).mockResolvedValue(true);
});

afterEach(() => jest.restoreAllMocks());

it('keeps the whole subject and body, whatever characters they contain', () => {
  const url = buildMailtoUrl(email);
  expect(url.startsWith('mailto:sesizari@ps1.ro?')).toBe(true);

  const params = new Map(
    url
      .slice(url.indexOf('?') + 1)
      .split('&')
      .map((pair) => pair.split('=').map(decodeURIComponent) as [string, string]),
  );
  expect(params.get('subject')).toBe(email.subject);
  expect(params.get('body')).toBe(email.body);
  expect(params.size).toBe(2);
});

it('keeps paragraphs and symbols in Airmail, which reads the body as HTML', () => {
  const airmail = IOS_MAIL_APPS.find((app) => app.label === 'Airmail')!;
  const url = airmail.buildUrl({ ...email, body: 'Bună ziua,\n\nLățime < 1 m & fără <semn>' });
  expect(decodeURIComponent(url.split('htmlBody=')[1])).toBe(
    'Bună ziua,<br><br>Lățime &lt; 1 m &amp; fără &lt;semn&gt;',
  );
});

it('opens the only available app without asking', async () => {
  mockInstalled('mailto:');
  const sheet = jest.spyOn(ActionSheetIOS, 'showActionSheetWithOptions');

  await expect(composeEmail(email)).resolves.toBe('left-app');
  expect(sheet).not.toHaveBeenCalled();
  expect(openURL).toHaveBeenCalledWith(buildMailtoUrl(email));
});

it('opens the app the user picks', async () => {
  mockInstalled('mailto:', 'ms-outlook:');
  jest
    .spyOn(ActionSheetIOS, 'showActionSheetWithOptions')
    .mockImplementation((options, callback) => callback(options.options.indexOf('Outlook')));

  await expect(composeEmail(email)).resolves.toBe('left-app');
  expect(openURL.mock.calls[0][0]).toMatch(/^ms-outlook:\/\/compose\?to=/);
});

it('reports a cancelled choice instead of an opened email', async () => {
  mockInstalled('mailto:', 'googlegmail:');
  jest
    .spyOn(ActionSheetIOS, 'showActionSheetWithOptions')
    .mockImplementation((options, callback) => callback(options.cancelButtonIndex!));

  await expect(composeEmail(email)).resolves.toBe('not-sent');
  expect(openURL).not.toHaveBeenCalled();
});

it('fails when there is no mail app', async () => {
  mockInstalled();
  await expect(composeEmail(email)).rejects.toThrow('No mail app available');
});

describe('with photos to attach', () => {
  it('fills in the mail sheet of iOS, and reports an email that was sent', async () => {
    composerAnswers('sent');

    await expect(composeEmail(email, photos)).resolves.toBe('sent');
    expect(MailComposer.composeAsync).toHaveBeenCalledWith({
      recipients: [email.to],
      subject: email.subject,
      body: email.body,
      attachments: photos,
    });
    expect(openURL).not.toHaveBeenCalled();
  });

  it.each(['cancelled', 'saved', 'undetermined'])('counts no email that was %s', async (status) => {
    composerAnswers(status);
    await expect(composeEmail(email, photos)).resolves.toBe('not-sent');
  });

  it('does not believe Android, which always answers that the email was sent', async () => {
    onPlatform('android');
    composerAnswers('sent');

    await expect(composeEmail(email, photos)).resolves.toBe('returned');
    expect(openURL).not.toHaveBeenCalled();
  });

  it('fails when the mail sheet cannot open', async () => {
    const unavailable = Object.assign(new Error('Mail services are not available'), { code: 'ERR_CANNOT_SEND_MAIL' });
    jest.mocked(MailComposer.composeAsync).mockRejectedValue(unavailable);

    const failure = await composeEmail(email, photos).catch((err) => err);
    expect(failure).toBe(unavailable);
    expect(failure).not.toBeInstanceOf(EmailSendError);
  });

  it.each(['ERR_SENDING_FAILED', 'ERR_UNKNOWN_RESULT'])(
    'tells an email that was open and did not leave (%s) from one that never opened',
    async (code) => {
      jest.mocked(MailComposer.composeAsync).mockRejectedValue(Object.assign(new Error('failed'), { code }));
      await expect(composeEmail(email, photos)).rejects.toBeInstanceOf(EmailSendError);
    },
  );
});

it('opens a link on Android when there is nothing to attach', async () => {
  onPlatform('android');

  await expect(composeEmail(email)).resolves.toBe('left-app');
  expect(openURL).toHaveBeenCalledWith(buildMailtoUrl(email));
  expect(MailComposer.composeAsync).not.toHaveBeenCalled();
});

describe('whether files can be attached', () => {
  it('is what the phone answers', async () => {
    await expect(canAttachFiles()).resolves.toBe(true);

    // An iPhone without an account in Apple's Mail app.
    jest.mocked(MailComposer.isAvailableAsync).mockResolvedValue(false);
    await expect(canAttachFiles()).resolves.toBe(false);

    jest.mocked(MailComposer.isAvailableAsync).mockRejectedValue(new Error('no module'));
    await expect(canAttachFiles()).resolves.toBe(false);
  });

  it('is never so on the web, where the composer says yes and drops the files', async () => {
    onPlatform('web');
    await expect(canAttachFiles()).resolves.toBe(false);
    expect(MailComposer.isAvailableAsync).not.toHaveBeenCalled();
  });
});

it('declares every scheme it asks iOS about', () => {
  const config = appConfig({ config: {} } as Parameters<typeof appConfig>[0]);
  const declared = config.ios?.infoPlist?.LSApplicationQueriesSchemes;
  expect(declared).toEqual(IOS_MAIL_APPS.map((app) => app.probe.split(':')[0]));
});
