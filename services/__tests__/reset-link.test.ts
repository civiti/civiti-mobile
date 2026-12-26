import * as WebBrowser from 'expo-web-browser';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';

import { redirectSystemPath } from '@/app/+native-intent';
import { performOAuthSignIn, resetPassword, signInWithResetCode, supabase } from '@/services/auth';

jest.mock('expo-web-browser', () => ({ openAuthSessionAsync: jest.fn() }));
jest.mock('@/constants/api', () => ({
  ...jest.requireActual('@/constants/api'),
  SUPABASE_URL: 'https://supabase.test',
  SUPABASE_PUBLISHABLE_KEY: 'key',
}));
jest.mock('expo-secure-store', () => {
  const store = new Map<string, string>();
  return {
    getItemAsync: async (key: string) => store.get(key) ?? null,
    setItemAsync: async (key: string, value: string) => void store.set(key, value),
    deleteItemAsync: async (key: string) => void store.delete(key),
  };
});

// Supabase accepts only this address, for a reset link and for Google.
const LINK = 'civitimobile://auth/callback?code=code-1';
const openLink = () => redirectSystemPath({ path: LINK, initial: false });
const session = {
  access_token: 'a.e30.c',
  refresh_token: 'refresh',
  token_type: 'bearer',
  expires_in: 3600,
  user: { id: 'ana', user_metadata: {} },
};
const browser = jest.mocked(WebBrowser.openAuthSessionAsync);
const usedCodes = () =>
  jest.mocked(globalThis.fetch).mock.calls.filter(([url]) => String(url).includes('grant_type=pkce')).length;

afterAll(() => supabase.auth.stopAutoRefresh());
beforeEach(async () => {
  await AsyncStorage.clear();
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  jest.spyOn(console, 'log').mockImplementation(() => undefined);
  globalThis.fetch = jest.fn(
    async (url: string) =>
      new Response(JSON.stringify(url.includes('/token') ? session : {}), {
        headers: { 'content-type': 'application/json' },
      }),
  ) as never;
});

describe.each(['ios', 'android'] as const)('on %s', (os) => {
  beforeEach(() => void jest.replaceProperty(Platform, 'OS', os));

  it('opens the form for a new password from the email', async () => {
    await resetPassword('ana@x.ro');
    expect(openLink()).toBe('/reset-password?code=code-1');
    expect(await signInWithResetCode('code-1')).toEqual({ error: null, isReset: true });
  });

  it('opens it also after a Google sign-in that was closed', async () => {
    browser.mockResolvedValue({ type: 'cancel' } as never);
    await performOAuthSignIn('google');
    expect(openLink()).toBe('/reset-password?code=code-1');
  });
});

describe('the end of a Google sign-in on Android', () => {
  beforeEach(() => void jest.replaceProperty(Platform, 'OS', 'android'));

  it('opens no screen, so that its code is used once, by the sign-in', async () => {
    let route: string | null = 'not asked';
    browser.mockImplementation(async () => {
      route = openLink();
      return { type: 'success', url: LINK };
    });
    const { data, error } = await performOAuthSignIn('google');
    expect(route).toBeNull();
    expect(error).toBeNull();
    expect(data?.user.id).toBe('ana');
    expect(usedCodes()).toBe(1);
  });

  it('is told apart from a reset when it starts the app afresh', async () => {
    browser.mockResolvedValue({ type: 'dismiss' } as never);
    await performOAuthSignIn('google');
    expect(openLink()).toBe('/reset-password?code=code-1');
    expect(await signInWithResetCode('code-1')).toEqual({ error: null, isReset: false });
  });
});

it('does not try a code again, which Android brings back at a later start, so a newer link still works', async () => {
  await resetPassword('ana@x.ro');
  await signInWithResetCode('code-1');
  await resetPassword('ana@x.ro');
  await signInWithResetCode('code-2');
  await resetPassword('ana@x.ro');
  // The link that started the app stays the first one, also after another was opened.
  expect(await signInWithResetCode('code-1')).toEqual({ error: null, isReset: false });
  expect(usedCodes()).toBe(2);
  expect(await signInWithResetCode('code-3')).toEqual({ error: null, isReset: true });
});

it('says when the code is refused', async () => {
  await resetPassword('ana@x.ro');
  globalThis.fetch = jest.fn(async () => new Response('{"msg":"no"}', { status: 400 })) as never;
  expect(await signInWithResetCode('code-1')).toEqual({ error: expect.anything(), isReset: false });
});
