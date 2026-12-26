import * as MailComposer from 'expo-mail-composer';
import { ActionSheetIOS, Linking, Platform } from 'react-native';

import appConfig from '@/app.config';
import { Localization } from '@/constants/localization';
import {
  buildMailtoUrl,
  canAttachFiles,
  chooseMailRoute,
  ComposerUnavailableError,
  EmailSendError,
  IOS_MAIL_APPS,
  openEmail,
  type MailRoute,
} from '@/utils/compose-email';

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

const composer: MailRoute = { kind: 'composer' };
const linkTo = (label: string): MailRoute => ({
  kind: 'link',
  app: IOS_MAIL_APPS.find((app) => app.label === label)!,
});
const defaultApp = linkTo(Localization.email.defaultApp);
/** The person taps the choice with this label. */
const pick = (label: string) =>
  jest
    .spyOn(ActionSheetIOS, 'showActionSheetWithOptions')
    .mockImplementation((options, callback) => callback(options.options.indexOf(label)));
const offered = (sheet: jest.SpyInstance) => sheet.mock.calls[0][0];
const noMailAccount = () => jest.mocked(MailComposer.isAvailableAsync).mockResolvedValue(false);

describe('choosing how the email opens, on an iPhone', () => {
  describe('for a report without photos', () => {
    it('takes the only installed app without asking', async () => {
      mockInstalled('mailto:');
      const sheet = jest.spyOn(ActionSheetIOS, 'showActionSheetWithOptions');

      await expect(chooseMailRoute({ photos: 0 })).resolves.toEqual(defaultApp);
      expect(sheet).not.toHaveBeenCalled();
      // The mail sheet would add nothing: there is nothing to attach.
      expect(MailComposer.isAvailableAsync).not.toHaveBeenCalled();
    });

    it('takes the app the person picks, with no word about photos', async () => {
      mockInstalled('mailto:', 'ms-outlook:');
      const sheet = pick('Outlook');

      await expect(chooseMailRoute({ photos: 0 })).resolves.toEqual(linkTo('Outlook'));
      expect(offered(sheet).options).toEqual([
        Localization.email.defaultApp,
        'Outlook',
        Localization.actions.cancel,
      ]);
      expect(offered(sheet).message).toBeUndefined();
    });
  });

  describe('for a report with photos', () => {
    it('takes the mail sheet without asking when no other mail app is installed', async () => {
      mockInstalled('mailto:');
      const sheet = jest.spyOn(ActionSheetIOS, 'showActionSheetWithOptions');

      await expect(chooseMailRoute({ photos: 3 })).resolves.toEqual(composer);
      expect(sheet).not.toHaveBeenCalled();
    });

    it('offers the mail sheet first, and says which choice carries the photos', async () => {
      mockInstalled('mailto:', 'googlegmail:', 'ms-outlook:');
      const sheet = pick(Localization.email.mailWithPhotos(3));

      await expect(chooseMailRoute({ photos: 3 })).resolves.toEqual(composer);
      // No "default app" here: it would mostly be Mail again, without the photos.
      expect(offered(sheet).options).toEqual([
        Localization.email.mailWithPhotos(3),
        'Gmail',
        'Outlook',
        Localization.actions.cancel,
      ]);
      expect(offered(sheet).message).toBe(Localization.email.chooseAppPhotosNote(3));
    });

    it('speaks of one photo when the report has one', async () => {
      mockInstalled('mailto:', 'googlegmail:');
      const sheet = pick('Gmail');

      await chooseMailRoute({ photos: 1 });
      expect(offered(sheet).options[0]).toBe('Mail (cu fotografia atașată)');
      expect(offered(sheet).message).toContain('primește fotografia automat');
    });

    it('lets the person pick another app, which will not carry them', async () => {
      mockInstalled('mailto:', 'googlegmail:');
      pick('Gmail');
      await expect(chooseMailRoute({ photos: 3 })).resolves.toEqual(linkTo('Gmail'));
    });

    // Someone who removed Apple's Mail app, or never added an account to it.
    it('offers only the installed apps to someone without an account in Mail', async () => {
      noMailAccount();
      mockInstalled('googlegmail:');
      const sheet = jest.spyOn(ActionSheetIOS, 'showActionSheetWithOptions');

      await expect(chooseMailRoute({ photos: 3 })).resolves.toEqual(linkTo('Gmail'));
      expect(sheet).not.toHaveBeenCalled();
    });

    it('keeps "the default app" among them, and promises no photos', async () => {
      noMailAccount();
      mockInstalled('mailto:', 'googlegmail:');
      const sheet = pick('Gmail');

      await chooseMailRoute({ photos: 3 });
      expect(offered(sheet).options).toEqual([Localization.email.defaultApp, 'Gmail', Localization.actions.cancel]);
      expect(offered(sheet).message).toBeUndefined();
    });

    it('leaves the mail sheet out when it was promised and did not come', async () => {
      mockInstalled('mailto:', 'googlegmail:');
      const sheet = pick('Gmail');

      await chooseMailRoute({ photos: 3, composer: false });
      expect(offered(sheet).options).toEqual([Localization.email.defaultApp, 'Gmail', Localization.actions.cancel]);
      expect(MailComposer.isAvailableAsync).not.toHaveBeenCalled();
    });
  });

  it('reports a cancelled choice', async () => {
    mockInstalled('mailto:', 'googlegmail:');
    jest
      .spyOn(ActionSheetIOS, 'showActionSheetWithOptions')
      .mockImplementation((options, callback) => callback(options.cancelButtonIndex!));

    await expect(chooseMailRoute({ photos: 0 })).resolves.toBeNull();
  });

  it('fails when there is no mail app', async () => {
    noMailAccount();
    mockInstalled();
    await expect(chooseMailRoute({ photos: 3 })).rejects.toThrow('No mail app available');
  });
});

describe('choosing how the email opens, on Android', () => {
  beforeEach(() => onPlatform('android'));

  it('attaches the photos in whatever mail app the person picks there', async () => {
    await expect(chooseMailRoute({ photos: 3 })).resolves.toEqual(composer);
  });

  it('opens a link when there is nothing to attach, or no mail app that takes files', async () => {
    await expect(chooseMailRoute({ photos: 0 })).resolves.toEqual(defaultApp);

    noMailAccount();
    await expect(chooseMailRoute({ photos: 3 })).resolves.toEqual(defaultApp);
  });
});

describe('opening the email through a link', () => {
  it('opens the chosen app with the email filled in, and cannot know more', async () => {
    await expect(openEmail(linkTo('Outlook'), email, photos)).resolves.toBe('left-app');
    expect(openURL.mock.calls[0][0]).toMatch(/^ms-outlook:\/\/compose\?to=/);
    expect(MailComposer.composeAsync).not.toHaveBeenCalled();

    await openEmail(defaultApp, email);
    expect(openURL).toHaveBeenLastCalledWith(buildMailtoUrl(email));
  });

  it('fails when the app does not open', async () => {
    openURL.mockRejectedValue(new Error('cannot open'));
    await expect(openEmail(linkTo('Gmail'), email)).rejects.toThrow('cannot open');
  });
});

describe('opening the email with photos attached', () => {
  it('fills in the mail sheet of iOS, and reports an email that was sent', async () => {
    composerAnswers('sent');

    await expect(openEmail(composer, email, photos)).resolves.toBe('sent');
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
    await expect(openEmail(composer, email, photos)).resolves.toBe('not-sent');
  });

  it('does not believe Android, which always answers that the email was sent', async () => {
    onPlatform('android');
    composerAnswers('sent');

    await expect(openEmail(composer, email, photos)).resolves.toBe('returned');
    expect(openURL).not.toHaveBeenCalled();
  });

  it('says when the mail sheet was promised and did not come', async () => {
    const unavailable = Object.assign(new Error('Mail services are not available'), { code: 'ERR_CANNOT_SEND_MAIL' });
    jest.mocked(MailComposer.composeAsync).mockRejectedValue(unavailable);

    await expect(openEmail(composer, email, photos)).rejects.toBeInstanceOf(ComposerUnavailableError);
  });

  it.each(['ERR_SENDING_FAILED', 'ERR_UNKNOWN_RESULT'])(
    'tells an email that was open and did not leave (%s) from one that never opened',
    async (code) => {
      jest.mocked(MailComposer.composeAsync).mockRejectedValue(Object.assign(new Error('failed'), { code }));
      await expect(openEmail(composer, email, photos)).rejects.toBeInstanceOf(EmailSendError);
    },
  );

  it('passes on any other failure as it is', async () => {
    const unreadable = Object.assign(new Error('File is not readable'), { code: 'ERR_FILE_SYSTEM_READ_PERMISSION' });
    jest.mocked(MailComposer.composeAsync).mockRejectedValue(unreadable);

    await expect(openEmail(composer, email, photos)).rejects.toBe(unreadable);
  });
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
    await expect(chooseMailRoute({ photos: 3 })).resolves.toEqual(defaultApp);
  });
});

it('declares every scheme it asks iOS about', () => {
  const config = appConfig({ config: {} } as Parameters<typeof appConfig>[0]);
  const declared = config.ios?.infoPlist?.LSApplicationQueriesSchemes;
  expect(declared).toEqual(IOS_MAIL_APPS.map((app) => app.probe.split(':')[0]));
});
