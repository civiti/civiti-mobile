import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from '@/constants/api';
import { TRIED_LINK_CODES_KEY } from '@/constants/storage-keys';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient, type User } from '@supabase/supabase-js';
import * as AppleAuthentication from 'expo-apple-authentication';
import * as SecureStore from 'expo-secure-store';
import * as WebBrowser from 'expo-web-browser';
import { Platform } from 'react-native';

// --- Storage adapter ---
// SecureStore has a ~2 KB value limit. Supabase sessions are 3-6 KB.
// This adapter chunks large values across multiple SecureStore keys.

const canUseLocalStorage =
  Platform.OS === 'web' && typeof localStorage !== 'undefined';

async function getItemNative(key: string): Promise<string | null> {
  const countStr = await SecureStore.getItemAsync(`${key}_count`);
  if (countStr) {
    const count = parseInt(countStr, 10);
    const chunks = await Promise.all(
      Array.from({ length: count }, (_, i) =>
        SecureStore.getItemAsync(`${key}_${i}`),
      ),
    );
    if (chunks.some((chunk) => chunk === null)) {
      return null;
    }
    return chunks.join('');
  }
  // Fall back to non-chunked read for sessions stored before this adapter
  return SecureStore.getItemAsync(key);
}

async function setItemNative(key: string, value: string): Promise<void> {
  if (!value) {
    await removeItemNative(key);
    return;
  }
  const chunks = value.match(/.{1,2048}/g) ?? [];
  await SecureStore.setItemAsync(`${key}_count`, String(chunks.length));
  await Promise.all(
    chunks.map((chunk, i) => SecureStore.setItemAsync(`${key}_${i}`, chunk)),
  );
}

async function removeItemNative(key: string): Promise<void> {
  const countStr = await SecureStore.getItemAsync(`${key}_count`);
  if (countStr) {
    const count = parseInt(countStr, 10);
    await Promise.all(
      Array.from({ length: count }, (_, i) =>
        SecureStore.deleteItemAsync(`${key}_${i}`),
      ),
    );
    await SecureStore.deleteItemAsync(`${key}_count`);
  }
  // Also delete the non-chunked key (migration from before this adapter)
  await SecureStore.deleteItemAsync(key);
}

const storageAdapter = {
  getItem: async (key: string): Promise<string | null> => {
    if (canUseLocalStorage) return localStorage.getItem(key);
    if (Platform.OS !== 'web') return getItemNative(key);
    return null;
  },
  setItem: async (key: string, value: string): Promise<void> => {
    if (canUseLocalStorage) {
      localStorage.setItem(key, value);
    } else if (Platform.OS !== 'web') {
      await setItemNative(key, value);
    }
  },
  removeItem: async (key: string): Promise<void> => {
    if (canUseLocalStorage) {
      localStorage.removeItem(key);
    } else if (Platform.OS !== 'web') {
      await removeItemNative(key);
    }
  },
};

// --- Supabase client ---

const isMissingConfig = !SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY;

if (isMissingConfig && __DEV__) {
  console.warn(
    '[auth] SUPABASE_URL or SUPABASE_PUBLISHABLE_KEY is not configured. ' +
      'Auth will not work. See .env.example.',
  );
}

export const supabase = createClient(
  SUPABASE_URL || 'https://placeholder.supabase.co',
  SUPABASE_PUBLISHABLE_KEY || 'placeholder',
  {
    auth: {
      storage: storageAdapter,
      autoRefreshToken: true,
      persistSession: true,
      flowType: 'pkce',
      // OAuth callback tokens are extracted manually via expo-linking (see S11)
      detectSessionInUrl: false,
    },
  },
);

// --- Auth functions ---

export function signInWithEmail(email: string, password: string) {
  return supabase.auth.signInWithPassword({ email, password });
}

/** Opens the app. Supabase accepts only addresses from its own list, and of ours just this one. */
const REDIRECT_URI = 'civitimobile://auth/callback';

/** Extract OAuth params from both PKCE (?code=) and implicit (#access_token=) redirects. */
function extractOAuthParams(url: string): {
  code?: string;
  accessToken?: string;
  refreshToken?: string;
} {
  // PKCE: code is in query params
  try {
    const queryCode = new URL(url).searchParams.get('code');
    if (queryCode) return { code: queryCode };
  } catch (e) {
    // Custom scheme URLs may not parse on all platforms — fall through to hash parsing
    console.warn('[auth] URL parse fell through to hash parsing:', e);
  }

  // Implicit: tokens in hash fragment
  const hash = url.split('#')[1];
  if (!hash) return {};
  const params = new URLSearchParams(hash);
  const accessToken = params.get('access_token') ?? undefined;
  const refreshToken = params.get('refresh_token') ?? undefined;
  return { accessToken, refreshToken };
}

/**
 * Native Apple Sign-In via expo-apple-authentication.
 * Returns a Supabase session by passing Apple's ID token to signInWithIdToken.
 */
async function performNativeAppleSignIn() {
  const credential = await AppleAuthentication.signInAsync({
    requestedScopes: [
      AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
      AppleAuthentication.AppleAuthenticationScope.EMAIL,
    ],
  });

  if (!credential.identityToken) {
    return { data: null, error: new Error('No identity token returned from Apple') };
  }

  const appleToken = { provider: 'apple', token: credential.identityToken } as const;
  const { givenName, familyName } = credential.fullName ?? {};
  const fullName = [givenName, familyName].filter(Boolean).join(' ');
  if (!fullName) {
    const { data, error } = await supabase.auth.signInWithIdToken(appleToken);
    return { data: data.session, error };
  }

  // Apple gives the name only the first time. The server takes the public name of a new account
  // from the first token it sees, so the app gets its session only when the name is in it.
  const { auth } = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, storageKey: 'apple-sign-in' },
  });
  const { data: first, error } = await auth.signInWithIdToken(appleToken);
  if (error) return { data: null, error };

  let session = first.session;
  const { error: updateError } = await auth.updateUser({
    data: { full_name: fullName, given_name: givenName, family_name: familyName },
  });
  if (updateError) {
    console.warn('[auth] Failed to save Apple user name:', updateError.message);
  } else {
    const { data: renewed } = await auth.refreshSession();
    session = renewed.session ?? session;
  }
  const { data, error: sessionError } = await supabase.auth.setSession(session);
  return { data: data.session, error: sessionError };
}

let hasOpenBrowserSignIn = false;

/** Whether a sign-in in the browser is still running, up to the session it ends with. */
export function isBrowserSignInOpen(): boolean {
  return hasOpenBrowserSignIn;
}

/**
 * Opens a browser-based OAuth flow and exchanges the result for a Supabase session.
 * Uses SFAuthenticationSession (iOS) / Chrome Custom Tabs (Android).
 * For Apple on iOS, uses the native sign-in dialog instead.
 */
export async function performOAuthSignIn(provider: 'google' | 'apple') {
  // Use native Apple Sign-In on iOS
  if (provider === 'apple' && Platform.OS === 'ios') {
    try {
      return await performNativeAppleSignIn();
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code;
      if (code === 'ERR_REQUEST_CANCELED') {
        return { data: null, error: null };
      }
      console.warn('[auth] Native Apple sign-in failed:', err);
      return {
        data: null,
        error: err instanceof Error ? err : new Error('Apple sign-in failed'),
      };
    }
  }
  hasOpenBrowserSignIn = true;
  try {
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider,
      options: {
        redirectTo: REDIRECT_URI,
        skipBrowserRedirect: true,
      },
    });

    if (error || !data.url) {
      return { data: null, error: error ?? new Error('No auth URL returned') };
    }

    const result = await WebBrowser.openAuthSessionAsync(data.url, REDIRECT_URI, {
      preferEphemeralSession: true,
    });

    if (result.type !== 'success') {
      // User cancelled or dismissed — not an error
      return { data: null, error: null };
    }

    if (__DEV__) console.log('[auth] OAuth redirect URL:', result.url);
    const params = extractOAuthParams(result.url);

    if (params.code) {
      const exchange = await supabase.auth.exchangeCodeForSession(params.code);
      return { data: exchange.data?.session ?? null, error: exchange.error };
    }

    if (params.accessToken && params.refreshToken) {
      const { data: sessionData, error: sessionError } = await supabase.auth.setSession({
        access_token: params.accessToken,
        refresh_token: params.refreshToken,
      });
      return { data: sessionData?.session ?? null, error: sessionError };
    }

    if (params.accessToken) {
      return { data: null, error: new Error('Implicit flow returned access_token without refresh_token') };
    }

    return { data: null, error: new Error('No auth tokens in redirect URL') };
  } catch (err) {
    console.warn(`[auth] OAuth ${provider} sign-in failed:`, err);
    return {
      data: null,
      error: err instanceof Error ? err : new Error('OAuth sign-in failed'),
    };
  } finally {
    hasOpenBrowserSignIn = false;
  }
}

/** Longer than Supabase takes from making an account to its first sign-in, which is seconds. */
const FIRST_SIGN_IN_MS = 60_000;

/**
 * Whether this sign-in made the account. Both times are Supabase's, so the phone's clock doesn't
 * matter. When one is missing the account counts as existing, which keeps what it has saved.
 */
export function isNewAccount(user: User): boolean {
  return Date.parse(user.last_sign_in_at ?? '') - Date.parse(user.created_at) < FIRST_SIGN_IN_MS;
}

/** Whether this phone can ask the user to confirm with Apple before their account is deleted. */
export function canConfirmWithApple(user: User | null): boolean {
  const providers: unknown = user?.app_metadata.providers;
  return Platform.OS === 'ios' && Array.isArray(providers) && providers.includes('apple');
}

/**
 * Asks for a new Sign in with Apple and returns its one-time code, valid for five minutes.
 *
 * Resolves to null when Apple can't answer, because the account must still be deleted, and to
 * 'cancelled' when the user closes the dialog.
 */
export async function requestAppleAuthorizationCode(): Promise<string | null | 'cancelled'> {
  try {
    return (await AppleAuthentication.signInAsync()).authorizationCode;
  } catch (err) {
    if ((err as { code?: string }).code === 'ERR_REQUEST_CANCELED') return 'cancelled';
    console.warn('[auth] Apple confirmation failed:', err);
    return null;
  }
}

export function signUp(
  email: string,
  password: string,
  metadata?: Record<string, string>,
) {
  return supabase.auth.signUp({
    email,
    password,
    options: metadata ? { data: metadata } : undefined,
  });
}

/** Pass `{ scope: 'local' }` to end only the session on this phone. */
export function signOut(options?: { scope: 'local' }) {
  return supabase.auth.signOut(options);
}

export function getSession() {
  return supabase.auth.getSession();
}

export function onAuthStateChange(
  callback: Parameters<typeof supabase.auth.onAuthStateChange>[0],
) {
  return supabase.auth.onAuthStateChange(callback);
}

export function resetPassword(email: string) {
  return supabase.auth.resetPasswordForEmail(email, { redirectTo: REDIRECT_URI });
}

/**
 * Signs in with the code from a reset link, to choose a new password. A code can be tried once,
 * and only on the phone that asked for the link.
 *
 * `isReset` is false when there is no password to choose: the code ended a Google sign-in, which has
 * the same address and can start the app afresh on Android, or it was tried before.
 */
export async function signInWithResetCode(code: string) {
  // Android opens the app again with the link that first started it, even days and other links
  // later. Trying its code once more would also make a newer link useless.
  const stored = await AsyncStorage.getItem(TRIED_LINK_CODES_KEY).catch(() => null);
  const tried = stored?.split(' ') ?? [];
  if (tried.includes(code)) return { error: null, isReset: false };
  await AsyncStorage.setItem(TRIED_LINK_CODES_KEY, [...tried, code].slice(-10).join(' ')).catch(
    () => undefined,
  );

  const { data, error } = await supabase.auth.exchangeCodeForSession(code);
  // auth-js remembers what it asked the code for. Its types leave this out.
  const { redirectType } = data as { redirectType?: string | null };
  return { error, isReset: redirectType === 'PASSWORD_RECOVERY' };
}

export function updatePassword(newPassword: string) {
  return supabase.auth.updateUser({ password: newPassword });
}
