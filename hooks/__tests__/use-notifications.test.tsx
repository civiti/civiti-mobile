import AsyncStorage from '@react-native-async-storage/async-storage';
import { router, Stack } from 'expo-router';
import { act, renderRouter, screen } from 'expo-router/testing-library';
import { useSyncExternalStore } from 'react';
import { Alert, Platform, Text, type AlertButton } from 'react-native';

import { Localization } from '@/constants/localization';
import { PUSH_PERMISSION_ASKED_KEY } from '@/constants/storage-keys';
import { useNotifications } from '@/hooks/use-notifications';
import {
  getAndStorePushToken,
  getStoredPushToken,
  hasNotificationPermission,
  isTokenRegistered,
  registerPushTokenWithBackend,
  requestNotificationPermission,
} from '@/services/notifications';

jest.mock('expo-notifications', () => ({
  setNotificationHandler: jest.fn(),
  setBadgeCountAsync: jest.fn(),
  addNotificationReceivedListener: () => ({ remove: jest.fn() }),
  addNotificationResponseReceivedListener: () => ({ remove: jest.fn() }),
  getLastNotificationResponse: () => null,
}));
jest.mock('expo', () => ({ ...jest.requireActual('expo'), isRunningInExpoGo: () => false }));
jest.mock('@/services/notifications', () => ({
  clearStoredPushToken: jest.fn(async () => undefined),
  deregisterPushToken: jest.fn(),
  getAndStorePushToken: jest.fn(async () => 'token'),
  getStoredPushToken: jest.fn(async () => null),
  hasNotificationPermission: jest.fn(async () => false),
  isTokenRegistered: jest.fn(async () => true),
  registerPushTokenWithBackend: jest.fn(async () => undefined),
  requestNotificationPermission: jest.fn(async () => true),
}));

// ─── The session ────────────────────────────────────────────────

const mockAuth = {
  session: null as object | null,
  listeners: new Set<() => void>(),
  subscribe: (listener: () => void) => {
    mockAuth.listeners.add(listener);
    return () => mockAuth.listeners.delete(listener);
  },
};
jest.mock('@/store/auth-context', () => ({
  useAuth: () => ({ session: mockUseSession() }),
}));
const mockUseSession = () => useSyncExternalStore(mockAuth.subscribe, () => mockAuth.session);
const setSession = (session: object | null) =>
  act(async () => {
    mockAuth.session = session;
    mockAuth.listeners.forEach((listener) => listener());
  });
const signIn = () => setSession({ user: { id: 'ana' } });

// ─── The app ────────────────────────────────────────────────────

function Root() {
  useNotifications();
  return <Stack />;
}
const names = [
  'index',
  '(auth)/login',
  'new-issue/index',
  'new-issue/details',
  'new-issue/success',
];
const app = {
  _layout: Root,
  ...Object.fromEntries(names.map((name) => [name, () => <Text>{name}</Text>])),
};

const text = Localization.notifications;
const alert = jest.spyOn(Alert, 'alert');
const questions = () => alert.mock.calls.filter(([title]) => title === text.permissionTitle);
const answer = (label: string) =>
  act(async () =>
    (questions().at(-1)?.[2] as AlertButton[]).find((choice) => choice.text === label)?.onPress?.(),
  );
const pass = (ms: number) => act(() => jest.advanceTimersByTimeAsync(ms));
const go = (path: Parameters<typeof router.replace>[0]) => act(() => router.replace(path));
const wasAsked = () => AsyncStorage.getItem(PUSH_PERMISSION_ASKED_KEY);

beforeEach(async () => {
  jest.clearAllMocks();
  // React Native has it, Jest does not.
  globalThis.requestIdleCallback = ((callback: () => void) => setTimeout(callback, 1)) as never;
  await AsyncStorage.clear();
  mockAuth.session = null;
  alert.mockImplementation(() => undefined);
  jest.spyOn(console, 'warn').mockImplementation(() => undefined);
});

describe('the question about notifications', () => {
  it('comes once after signing in, and never again after a no', async () => {
    await renderRouter(app, { initialUrl: '/' });
    await pass(2000);
    expect(questions()).toHaveLength(0);

    await signIn();
    await pass(2000);
    expect(questions()).toHaveLength(1);
    // The same person: the session was only renewed.
    await signIn();
    await pass(2000);
    expect(questions()).toHaveLength(1);

    await answer(text.permissionDeny);
    // That answer belonged to the session before, so it comes once more.
    await signIn();
    await pass(2000);
    await answer(text.permissionDeny);
    expect(await wasAsked()).toBe('declined');
    await signIn();
    await pass(2000);
    expect(questions()).toHaveLength(2);
    expect(requestNotificationPermission).not.toHaveBeenCalled();
  });

  it('registers the phone after a yes', async () => {
    await renderRouter(app, { initialUrl: '/' });
    await signIn();
    await pass(2000);
    await answer(text.permissionAllow);
    expect(getAndStorePushToken).toHaveBeenCalledTimes(1);
    expect(registerPushTokenWithBackend).toHaveBeenCalledWith('token', 'ana');
    expect(await wasAsked()).toBe('true');
  });

  it.each(['ios', 'android'] as const)('leaves %s unregistered after a no, also when the phone allows it', async (os) => {
    const platform = jest.replaceProperty(Platform, 'OS', os);
    jest.mocked(hasNotificationPermission).mockResolvedValue(true);
    await renderRouter(app, { initialUrl: '/' });
    await signIn();
    await pass(2000);
    await answer(text.permissionDeny);
    await signIn();
    await pass(2000);
    platform.restore();
    jest.mocked(hasNotificationPermission).mockResolvedValue(false);
    expect(getAndStorePushToken).not.toHaveBeenCalled();
    expect(questions()).toHaveLength(1);
  });

  it.each(['ios', 'android'] as const)('registers %s later when it refused and its settings allow it by then', async (os) => {
    const platform = jest.replaceProperty(Platform, 'OS', os);
    jest.mocked(requestNotificationPermission).mockResolvedValueOnce(false);
    const { unmount } = await renderRouter(app, { initialUrl: '/' });
    await signIn();
    await pass(2000);
    await answer(text.permissionAllow);
    await unmount();
    expect(getAndStorePushToken).not.toHaveBeenCalled();

    const startAgain = async () => {
      mockAuth.session = null;
      const app2 = await renderRouter(app, { initialUrl: '/' });
      await signIn();
      await pass(2000);
      await app2.unmount();
    };
    await startAgain();
    expect(getAndStorePushToken).not.toHaveBeenCalled();

    jest.mocked(hasNotificationPermission).mockResolvedValueOnce(true);
    await startAgain();
    expect(registerPushTokenWithBackend).toHaveBeenCalledWith('token', 'ana');
    platform.restore();
    // Nobody is asked twice.
    expect(questions()).toHaveLength(1);
    expect(requestNotificationPermission).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['ios', 1],
    ['android', 0],
  ] as const)('after an answer kept by an older version, looks at the settings of %s', async (os, times) => {
    // Older Android versions allow notifications without asking, so there the no counts.
    const platform = jest.replaceProperty(Platform, 'OS', os);
    await AsyncStorage.setItem(PUSH_PERMISSION_ASKED_KEY, 'true');
    jest.mocked(hasNotificationPermission).mockResolvedValueOnce(true);
    await renderRouter(app, { initialUrl: '/' });
    await signIn();
    await pass(2000);
    platform.restore();
    expect(getAndStorePushToken).toHaveBeenCalledTimes(times);
    expect(questions()).toHaveLength(0);
  });

  it('is not needed on a phone that is already registered', async () => {
    jest.mocked(getStoredPushToken).mockResolvedValueOnce('old');
    jest.mocked(isTokenRegistered).mockResolvedValueOnce(false);
    await renderRouter(app, { initialUrl: '/' });
    await signIn();
    await pass(2000);
    expect(registerPushTokenWithBackend).toHaveBeenCalledWith('old', 'ana');
    expect(questions()).toHaveLength(0);
  });

  it('registers the phone again when another account signs in without signing out', async () => {
    jest.mocked(getStoredPushToken).mockResolvedValue('old');
    jest.mocked(isTokenRegistered).mockImplementation(async (userId) => userId === 'ana');
    await renderRouter(app, { initialUrl: '/' });
    await signIn();
    await pass(2000);
    expect(registerPushTokenWithBackend).not.toHaveBeenCalled();
    await setSession({ user: { id: 'ion' } });
    await pass(2000);
    jest.mocked(getStoredPushToken).mockResolvedValue(null);
    jest.mocked(isTokenRegistered).mockResolvedValue(true);
    expect(registerPushTokenWithBackend).toHaveBeenCalledTimes(1);
    expect(registerPushTokenWithBackend).toHaveBeenCalledWith('old', 'ion');
  });

  describe('for someone who is reporting', () => {
    const openCameraAfterSigningIn = async () => {
      await renderRouter(app, { initialUrl: '/login?next=new-issue' });
      await signIn();
      await pass(2000); // the next screen may take a moment
      await go('/new-issue');
      await pass(2000);
    };

    it('waits for the check mark at the end', async () => {
      await openCameraAfterSigningIn();
      await go('/new-issue/details');
      await pass(60_000);
      expect(questions()).toHaveLength(0);

      await go('/new-issue/success');
      expect(screen).toHavePathname('/new-issue/success');
      await pass(500);
      expect(questions()).toHaveLength(0);
      await pass(1500);
      expect(questions()).toHaveLength(1);
      await answer(text.permissionAllow);
      expect(registerPushTokenWithBackend).toHaveBeenCalledWith('token', 'ana');
    });

    it('comes later when the flow is closed without a report', async () => {
      await openCameraAfterSigningIn();
      await go('/');
      await pass(2000);
      expect(questions()).toHaveLength(1);
    });

    it('comes once, also when the session is renewed on the way', async () => {
      await openCameraAfterSigningIn();
      await signIn();
      await pass(2000);
      expect(questions()).toHaveLength(0);
      await go('/new-issue/success');
      await pass(2000);
      expect(questions()).toHaveLength(1);
      await answer(text.permissionDeny);
      expect(await wasAsked()).toBe('declined');
    });

    it('does not come over the camera of the next report', async () => {
      await openCameraAfterSigningIn();
      await go('/');
      await pass(100);
      await go('/new-issue');
      await pass(5000);
      expect(questions()).toHaveLength(0);
      await go('/');
      await pass(2000);
      expect(questions()).toHaveLength(1);
    });
  });

  it('does not come after signing out', async () => {
    await renderRouter(app, { initialUrl: '/' });
    await signIn();
    await setSession(null);
    await pass(2000);
    expect(questions()).toHaveLength(0);
  });
});
