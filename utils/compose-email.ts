import * as MailComposer from 'expo-mail-composer';
import { ActionSheetIOS, Linking, Platform } from 'react-native';

import { Localization } from '@/constants/localization';

export type Email = {
  to: string;
  subject: string;
  body: string;
};

/** What the app knows once the email was put in front of the person. */
export type ComposeOutcome =
  /** The mail sheet of iOS says the email is on its way. */
  | 'sent'
  /** The person kept the email as a draft, or closed it. */
  | 'not-sent'
  /** A mail app is open. Whether the email was sent can only be asked when the person is back. */
  | 'left-app'
  /** The person is back from a mail app on Android, which does not say what happened there. */
  | 'returned';

/** The mail sheet was open, and the email was neither sent nor kept. */
export class EmailSendError extends Error {
  name = 'EmailSendError';
}

/** The phone said it can attach files, and then the mail sheet did not open. */
export class ComposerUnavailableError extends Error {
  name = 'ComposerUnavailableError';
}

/** What the mail sheet of iOS answers once it has been on screen and the email did not leave. */
const SEND_FAILURE_CODES = ['ERR_SENDING_FAILED', 'ERR_UNKNOWN_RESULT'];
/** And what it answers when it cannot come on screen at all. */
const COMPOSER_UNAVAILABLE_CODE = 'ERR_CANNOT_SEND_MAIL';

type MailApp = {
  label: string;
  /** Opened only to ask iOS whether the app is installed. Each scheme must be in
   *  LSApplicationQueriesSchemes in app.config.ts, or iOS always answers no. */
  probe: string;
  buildUrl: (email: Email) => string;
};

function buildQuery(params: Record<string, string>): string {
  return Object.entries(params)
    .map(([key, value]) => `${key}=${encodeURIComponent(value)}`)
    .join('&');
}

function toHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\n/g, '<br>');
}

export function buildMailtoUrl({ to, subject, body }: Email): string {
  const recipient = encodeURIComponent(to).replace(/%40/g, '@');
  return `mailto:${recipient}?${buildQuery({ subject, body })}`;
}

/** Whatever app the phone opens for an email address. */
const DEFAULT_MAIL_APP: MailApp = {
  label: Localization.email.defaultApp,
  probe: 'mailto:',
  buildUrl: buildMailtoUrl,
};

/** Only apps that accept a recipient, a subject and a body in their link. */
export const IOS_MAIL_APPS: readonly MailApp[] = [
  DEFAULT_MAIL_APP,
  {
    label: 'Gmail',
    probe: 'googlegmail://',
    buildUrl: (email) => `googlegmail://co?${buildQuery(email)}`,
  },
  {
    label: 'Outlook',
    probe: 'ms-outlook://',
    buildUrl: (email) => `ms-outlook://compose?${buildQuery(email)}`,
  },
  {
    label: 'Yahoo Mail',
    probe: 'ymail://',
    buildUrl: (email) => `ymail://mail/compose?${buildQuery(email)}`,
  },
  {
    label: 'Spark',
    probe: 'readdle-spark://',
    buildUrl: ({ to, subject, body }) =>
      `readdle-spark://compose?${buildQuery({ recipient: to, subject, body })}`,
  },
  {
    label: 'Airmail',
    probe: 'airmail://',
    buildUrl: ({ to, subject, body }) =>
      `airmail://compose?${buildQuery({ to, subject, htmlBody: toHtml(body) })}`,
  },
  {
    label: 'Superhuman',
    probe: 'superhuman://',
    buildUrl: (email) => `superhuman://compose?${buildQuery(email)}`,
  },
  {
    label: 'Fastmail',
    probe: 'fastmail://',
    buildUrl: (email) => `fastmail://mail/compose?${buildQuery(email)}`,
  },
];

/**
 * How the email reaches a mail app.
 * - `composer`: the mail sheet of iOS, or on Android the mail app the person picks. It takes files.
 * - `link`: a link that opens a mail app. It carries only the recipient, the subject and the text.
 */
export type MailRoute = { kind: 'composer' } | { kind: 'link'; app: MailApp };

/**
 * Whether this phone can open an email with files attached.
 *
 * On iOS only the mail sheet of the system takes files, and it exists only for someone who
 * has an account in Apple's Mail app. On the web the composer says yes and drops the files.
 */
export async function canAttachFiles(): Promise<boolean> {
  if (Platform.OS !== 'ios' && Platform.OS !== 'android') return false;
  return MailComposer.isAvailableAsync().catch(() => false);
}

function chooseRoute(routes: readonly MailRoute[], photos: number): Promise<MailRoute | null> {
  const withFiles = routes.some((route) => route.kind === 'composer');
  return new Promise((resolve) => {
    ActionSheetIOS.showActionSheetWithOptions(
      {
        title: Localization.email.chooseApp,
        // Said once, so that nobody picks an app without knowing what it costs them.
        message: withFiles ? Localization.email.chooseAppPhotosNote(photos) : undefined,
        options: [
          ...routes.map((route) =>
            route.kind === 'composer' ? Localization.email.mailWithPhotos(photos) : route.app.label,
          ),
          Localization.actions.cancel,
        ],
        cancelButtonIndex: routes.length,
      },
      (index) => resolve(routes[index] ?? null),
    );
  });
}

/**
 * Finds how the email can be opened, and asks the person when there are several ways.
 * It comes before the instructions, because what the person has to do with the photos
 * depends on it.
 *
 * `photos`: how many photos the email has to carry. `composer: false` leaves out the way
 * that takes files, for a phone that offered it and then could not open it.
 *
 * Resolves to null when the person cancels, and rejects when no app can open an email.
 */
export async function chooseMailRoute({
  photos,
  composer = true,
}: {
  photos: number;
  composer?: boolean;
}): Promise<MailRoute | null> {
  const takesFiles = photos > 0 && composer && (await canAttachFiles());

  // Android offers its own choice of mail apps, on both ways.
  if (Platform.OS !== 'ios') {
    return takesFiles ? { kind: 'composer' } : { kind: 'link', app: DEFAULT_MAIL_APP };
  }

  const installed = await Promise.all(
    IOS_MAIL_APPS.map((app) => Linking.canOpenURL(app.probe).catch(() => false)),
  );
  const routes: MailRoute[] = IOS_MAIL_APPS.filter((_, index) => installed[index])
    // Beside the mail sheet, "the default app" would mostly be Mail again, without the photos.
    .filter((app) => !(takesFiles && app === DEFAULT_MAIL_APP))
    .map((app) => ({ kind: 'link', app }));
  if (takesFiles) routes.unshift({ kind: 'composer' });

  if (routes.length === 0) throw new Error('No mail app available');
  return routes.length === 1 ? routes[0] : chooseRoute(routes, photos);
}

async function openWithAttachments(email: Email, attachments: readonly string[]): Promise<ComposeOutcome> {
  const { status } = await MailComposer.composeAsync({
    recipients: [email.to],
    subject: email.subject,
    body: email.body,
    attachments: [...attachments],
  }).catch((err: { code?: string; message?: string }) => {
    if (SEND_FAILURE_CODES.includes(err?.code ?? '')) throw new EmailSendError(err.message);
    if (err?.code === COMPOSER_UNAVAILABLE_CODE) throw new ComposerUnavailableError(err.message);
    throw err;
  });
  // Android answers "sent" whatever the person did in the mail app.
  if (Platform.OS === 'android') return 'returned';
  return status === MailComposer.MailComposerStatus.SENT ? 'sent' : 'not-sent';
}

/**
 * Puts the email in front of the person, filled in, on the way that `chooseMailRoute` gave.
 * `attachments` are files on the phone; a link leaves them behind.
 *
 * Rejects when the app cannot be opened, with an `EmailSendError` when sending failed, and
 * with a `ComposerUnavailableError` when the mail sheet was promised and did not come.
 */
export async function openEmail(
  route: MailRoute,
  email: Email,
  attachments: readonly string[] = [],
): Promise<ComposeOutcome> {
  if (route.kind === 'composer') return openWithAttachments(email, attachments);
  await Linking.openURL(route.app.buildUrl(email));
  return 'left-app';
}
