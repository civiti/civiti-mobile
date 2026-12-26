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
  /** The person gave up, or kept the email as a draft. */
  | 'not-sent'
  /** A mail app is open. Whether the email was sent can only be asked when the person is back. */
  | 'left-app'
  /** The person is back from a mail app on Android, which does not say what happened there. */
  | 'returned';

/** The mail sheet was open, and the email was neither sent nor kept. */
export class EmailSendError extends Error {
  name = 'EmailSendError';
}

/** What the mail sheet of iOS answers once it has been on screen and the email did not leave. */
const SEND_FAILURE_CODES = ['ERR_SENDING_FAILED', 'ERR_UNKNOWN_RESULT'];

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

/** Only apps that accept a recipient, a subject and a body in their link. */
export const IOS_MAIL_APPS: readonly MailApp[] = [
  {
    label: Localization.email.defaultApp,
    probe: 'mailto:',
    buildUrl: buildMailtoUrl,
  },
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

function chooseApp(apps: readonly MailApp[]): Promise<MailApp | null> {
  return new Promise((resolve) => {
    ActionSheetIOS.showActionSheetWithOptions(
      {
        title: Localization.email.chooseApp,
        options: [...apps.map((app) => app.label), Localization.actions.cancel],
        cancelButtonIndex: apps.length,
      },
      (index) => resolve(apps[index] ?? null),
    );
  });
}

/**
 * Whether this phone can open an email with files attached. A link to a mail app, which is
 * all that `openMailApp` has, carries only the recipient, the subject and the text.
 *
 * On iOS only the mail sheet of the system takes files, and it exists only for someone who
 * has an account in Apple's Mail app. On the web the composer says yes and drops the files.
 */
export async function canAttachFiles(): Promise<boolean> {
  if (Platform.OS !== 'ios' && Platform.OS !== 'android') return false;
  return MailComposer.isAvailableAsync().catch(() => false);
}

/**
 * Opens a mail app through a link. On iOS the user chooses when several are installed;
 * Android offers its own choice.
 */
async function openMailApp(email: Email): Promise<ComposeOutcome> {
  if (Platform.OS !== 'ios') {
    await Linking.openURL(buildMailtoUrl(email));
    return 'left-app';
  }

  const installed = await Promise.all(
    IOS_MAIL_APPS.map((app) => Linking.canOpenURL(app.probe).catch(() => false)),
  );
  const available = IOS_MAIL_APPS.filter((_, index) => installed[index]);
  if (available.length === 0) {
    throw new Error('No mail app available');
  }

  const app = available.length === 1 ? available[0] : await chooseApp(available);
  if (!app) return 'not-sent';

  await Linking.openURL(app.buildUrl(email));
  return 'left-app';
}

/** Opens the email with files attached. Call it only when `canAttachFiles` said yes. */
async function openWithAttachments(email: Email, attachments: readonly string[]): Promise<ComposeOutcome> {
  const { status } = await MailComposer.composeAsync({
    recipients: [email.to],
    subject: email.subject,
    body: email.body,
    attachments: [...attachments],
  }).catch((err: { code?: string; message?: string }) => {
    throw SEND_FAILURE_CODES.includes(err?.code ?? '') ? new EmailSendError(err.message) : err;
  });
  // Android answers "sent" whatever the person did in the mail app.
  if (Platform.OS === 'android') return 'returned';
  return status === MailComposer.MailComposerStatus.SENT ? 'sent' : 'not-sent';
}

/**
 * Puts the email in front of the person, filled in. With `attachments` (files on the phone)
 * it opens where files can be attached; without, in a mail app, through a link.
 *
 * Rejects when no app can open it, and with an `EmailSendError` when sending failed.
 */
export function composeEmail(
  email: Email,
  attachments: readonly string[] = [],
): Promise<ComposeOutcome> {
  return attachments.length > 0 ? openWithAttachments(email, attachments) : openMailApp(email);
}
