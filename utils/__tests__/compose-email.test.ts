import { ActionSheetIOS, Linking } from 'react-native';

import appConfig from '@/app.config';
import { buildMailtoUrl, composeEmail, IOS_MAIL_APPS } from '@/utils/compose-email';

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

let openURL: jest.SpyInstance;

beforeEach(() => {
  jest.clearAllMocks();
  openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined as never);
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

  await expect(composeEmail(email)).resolves.toBe(true);
  expect(sheet).not.toHaveBeenCalled();
  expect(openURL).toHaveBeenCalledWith(buildMailtoUrl(email));
});

it('opens the app the user picks', async () => {
  mockInstalled('mailto:', 'ms-outlook:');
  jest
    .spyOn(ActionSheetIOS, 'showActionSheetWithOptions')
    .mockImplementation((options, callback) => callback(options.options.indexOf('Outlook')));

  await expect(composeEmail(email)).resolves.toBe(true);
  expect(openURL.mock.calls[0][0]).toMatch(/^ms-outlook:\/\/compose\?to=/);
});

it('reports a cancelled choice instead of an opened email', async () => {
  mockInstalled('mailto:', 'googlegmail:');
  jest
    .spyOn(ActionSheetIOS, 'showActionSheetWithOptions')
    .mockImplementation((options, callback) => callback(options.cancelButtonIndex!));

  await expect(composeEmail(email)).resolves.toBe(false);
  expect(openURL).not.toHaveBeenCalled();
});

it('fails when there is no mail app', async () => {
  mockInstalled();
  await expect(composeEmail(email)).rejects.toThrow('No mail app available');
});

it('declares every scheme it asks iOS about', () => {
  const config = appConfig({ config: {} } as Parameters<typeof appConfig>[0]);
  const declared = config.ios?.infoPlist?.LSApplicationQueriesSchemes;
  expect(declared).toEqual(IOS_MAIL_APPS.map((app) => app.probe.split(':')[0]));
});
