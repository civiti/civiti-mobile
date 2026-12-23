import { ActionSheetIOS, Linking, Platform } from 'react-native';

import { Localization } from '@/constants/localization';

export type Email = {
  to: string;
  subject: string;
  body: string;
};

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
 * Opens a mail app with the email filled in. On iOS the user chooses when
 * several are installed; Android offers its own choice.
 *
 * Resolves to false when the user cancels on iOS, and rejects when no app can
 * open it. Android does not report a cancelled choice.
 */
export async function composeEmail(email: Email): Promise<boolean> {
  if (Platform.OS !== 'ios') {
    await Linking.openURL(buildMailtoUrl(email));
    return true;
  }

  const installed = await Promise.all(
    IOS_MAIL_APPS.map((app) => Linking.canOpenURL(app.probe).catch(() => false)),
  );
  const available = IOS_MAIL_APPS.filter((_, index) => installed[index]);
  if (available.length === 0) {
    throw new Error('No mail app available');
  }

  const app = available.length === 1 ? available[0] : await chooseApp(available);
  if (!app) return false;

  await Linking.openURL(app.buildUrl(email));
  return true;
}
