import * as AppleAuthentication from 'expo-apple-authentication';
import { Platform } from 'react-native';

import { performOAuthSignIn, supabase } from '@/services/auth';

jest.mock('expo-apple-authentication', () => ({
  signInAsync: jest.fn(),
  AppleAuthenticationScope: { FULL_NAME: 0, EMAIL: 1 },
}));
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

/** Supabase, with one account. Its tokens carry the name the account has when they are made. */
const account = { name: null as string | null, canRename: true, canRenew: true };
const newSession = () => {
  const encode = (value: object) => btoa(JSON.stringify(value)).replace(/=+$/, '');
  const expiresAt = Math.floor(Date.now() / 1000) + 3600;
  const payload = { sub: 'ana', exp: expiresAt, name: account.name };
  return {
    access_token: `${encode({ alg: 'HS256' })}.${encode(payload)}.${encode({})}`,
    refresh_token: 'refresh',
    token_type: 'bearer',
    expires_in: 3600,
    expires_at: expiresAt,
    user: { id: 'ana', user_metadata: { full_name: account.name } },
  };
};
const answer = (body: object, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const nameIn = (token?: string) =>
  token && JSON.parse(atob(token.split('.')[1])).name;

/** The names in the sessions that the app gets to see. */
const seen: (string | null)[] = [];

beforeAll(() => {
  supabase.auth.onAuthStateChange((event, session) => {
    if (event === 'SIGNED_IN') seen.push(nameIn(session?.access_token));
  });
});
afterAll(() => supabase.auth.stopAutoRefresh());

beforeEach(() => {
  seen.length = 0;
  Object.assign(account, { name: null, canRename: true, canRenew: true });
  jest.replaceProperty(Platform, 'OS', 'ios');
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  globalThis.fetch = jest.fn(async (url: string, init: RequestInit) => {
    if (url.includes('grant_type=id_token')) return answer(newSession());
    if (url.includes('grant_type=refresh_token')) {
      return account.canRenew ? answer(newSession()) : answer({ msg: 'no' }, 400);
    }
    if (init.method === 'PUT') {
      if (!account.canRename) return answer({ msg: 'no' }, 400);
      account.name = JSON.parse(String(init.body)).data.full_name;
    }
    return answer(newSession().user);
  }) as never;
});

const signInAs = (fullName: object | null) => {
  jest
    .mocked(AppleAuthentication.signInAsync)
    .mockResolvedValue({ identityToken: 'token', fullName } as never);
  return performOAuthSignIn('apple');
};

it('shows the app only a session with the name, which Apple gives only once', async () => {
  const { data, error } = await signInAs({ givenName: 'Ana', familyName: 'Pop' });
  expect(error).toBeNull();
  expect(data?.user.user_metadata.full_name).toBe('Ana Pop');
  expect(seen).toEqual(['Ana Pop']);
});

it.each(['canRename', 'canRenew'])('still signs in without %s', async (ability) => {
  Object.assign(account, { [ability]: false });
  const { data } = await signInAs({ givenName: 'Ana', familyName: null });
  expect(data?.user.id).toBe('ana');
  expect(seen).toEqual([null]);
});

it('signs in when Apple gives no name', async () => {
  const { data } = await signInAs({ givenName: null, familyName: null });
  expect(data?.user.id).toBe('ana');
  expect(seen).toEqual([null]);
});
