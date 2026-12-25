import AsyncStorage from '@react-native-async-storage/async-storage';
import { isRunningInExpoGo } from 'expo';
import { router, useGlobalSearchParams, usePathname } from 'expo-router';
import * as Notifications from 'expo-notifications';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { Alert, Platform } from 'react-native';

import { Localization } from '@/constants/localization';
import { PUSH_PERMISSION_ASKED_KEY } from '@/constants/storage-keys';
import {
  clearStoredPushToken,
  deregisterPushToken,
  getAndStorePushToken,
  getStoredPushToken,
  hasNotificationPermission,
  isTokenRegistered,
  registerPushTokenWithBackend,
  requestNotificationPermission,
} from '@/services/notifications';
import { useAuth } from '@/store/auth-context';
import type { NotificationData, NotificationRoute } from '@/types/notifications';

// ── Foreground display config (module-level, runs once) ──
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldPlaySound: true,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

// ── Runtime validation for external push data ──
function isValidNotificationRoute(data: unknown): data is NotificationRoute {
  if (!data || typeof data !== 'object') return false;
  const d = data as Record<string, unknown>;
  if (d.screen === 'issue' && typeof d.issueId === 'string' && d.issueId.trim().length > 0) return true;
  if (d.screen === 'achievements' || d.screen === 'badges') return true;
  return false;
}

function parseNotificationRoute(content: Notifications.NotificationContent): NotificationRoute | null {
  const data = content.data as NotificationData | undefined;
  if (data?.route && isValidNotificationRoute(data.route)) {
    return data.route;
  }
  return null;
}

// ── Routing ──
function navigateFromNotification(route: NotificationRoute): void {
  try {
    switch (route.screen) {
      case 'issue':
        router.push({ pathname: '/issues/[id]', params: { id: route.issueId } });
        break;
      case 'achievements':
        router.push('/achievements');
        break;
      case 'badges':
        router.push('/badges');
        break;
      default: {
        const _exhaustive: never = route;
        console.warn('[notifications] Unknown route:', _exhaustive);
      }
    }
  } catch (error) {
    console.warn('[notifications] Navigation from notification failed:', error);
    try {
      router.replace('/');
    } catch {
      // Terminal failure — app is in a broken state
    }
  }
}

// ── Badge context ──
type NotificationBadgeValue = {
  badgeCount: number;
  clearBadge: () => void;
};

export const NotificationBadgeContext =
  createContext<NotificationBadgeValue | null>(null);

export function useNotificationBadge(): NotificationBadgeValue {
  const ctx = useContext(NotificationBadgeContext);
  if (!ctx) {
    throw new Error(
      'useNotificationBadge must be used within a NotificationBadgeContext.Provider',
    );
  }
  return ctx;
}

// ── When to ask ──

// The answer that is kept. 'true' is a yes, but older versions kept it after any answer.
const DECLINED_IN_APP = 'declined';
/** The user agreed in the app but refused in the phone's own question. */
const REFUSED_IN_SYSTEM = 'refused';

/** Long enough to see that the report was sent, before the question covers it. */
const AFTER_REPORT_MS = 1000;

/**
 * Returns a function that waits while the user is reporting a problem: that flow already
 * asks for the camera and the location. It ends with its success screen, or when it is
 * closed. Signing in on the way to it is a part of it.
 */
function useEndOfReport(): () => Promise<void> {
  const pathname = usePathname();
  const { next } = useGlobalSearchParams<{ next?: string }>();
  const isReporting = pathname.startsWith('/new-issue')
    ? pathname !== '/new-issue/success'
    : next === 'new-issue';

  const latest = useRef({ isReporting, waiting: [] as (() => void)[] });
  useEffect(() => {
    latest.current.isReporting = isReporting;
    if (!isReporting) latest.current.waiting.splice(0).forEach((resume) => resume());
  }, [isReporting]);

  return useCallback(async () => {
    while (latest.current.isReporting) {
      await new Promise<void>((resolve) => latest.current.waiting.push(resolve));
      await new Promise((resolve) => setTimeout(resolve, AFTER_REPORT_MS));
    }
  }, []);
}

// ── Main hook (called once in root layout) ──
export function useNotifications(): NotificationBadgeValue {
  const { session } = useAuth();
  const waitForEndOfReport = useEndOfReport();
  const [badgeCount, setBadgeCount] = useState(0);
  const promptingRef = useRef(false);
  const prevSessionRef = useRef<typeof session | undefined>(undefined);
  const sessionRef = useRef(session);
  useEffect(() => { sessionRef.current = session; }, [session]);
  const coldStartResponseRef = useRef<Notifications.NotificationResponse | null>(null);

  const clearBadge = useCallback(() => {
    setBadgeCount(0);
    void Notifications.setBadgeCountAsync(0);
  }, []);

  // Sign-in: request permission + register token
  useEffect(() => {
    if (!session) return;

    // Process deferred cold-start notification now that session is available
    const deferred = coldStartResponseRef.current;
    if (deferred) {
      coldStartResponseRef.current = null;
      const route = parseNotificationRoute(deferred.notification.request.content);
      if (route) navigateFromNotification(route);
    }

    let cancelled = false;
    const userId = session.user.id;

    const setup = async () => {
      // A push token minted by a previous Expo Go session must never linger server-side —
      // it would duplicate every notification (delivered under the Expo Go icon). Remove any
      // such token, and never register while running in Expo Go.
      if (isRunningInExpoGo()) {
        const stale = await getStoredPushToken();
        if (!cancelled && stale) {
          // Only drop the local copy once the backend has actually deregistered it. A failed
          // (e.g. offline) deregister must keep the token locally so cleanup can retry on a
          // later Expo Go launch — otherwise it would be stranded server-side forever.
          try {
            await deregisterPushToken(stale);
            await clearStoredPushToken();
          } catch (err) {
            console.warn('[notifications] Failed to deregister Expo Go push token:', err);
          }
        }
        return;
      }

      // If token exists locally, just ensure backend registration
      const existing = await getStoredPushToken();
      if (cancelled) return;
      if (existing) {
        if (!(await isTokenRegistered(userId))) {
          try {
            await registerPushTokenWithBackend(existing, userId);
          } catch (err) {
            console.warn('[notifications] Backend registration retry failed:', err);
          }
        }
        return;
      }

      // Skip if user already dismissed the prompt
      const asked = await AsyncStorage.getItem(PUSH_PERMISSION_ASKED_KEY).catch(
        (error) => {
          console.warn('[notifications] Failed to read permission-asked flag:', error);
          return null;
        },
      );
      if (cancelled) return;
      // Older Android versions allow notifications without asking, so there a 'true' may be a no.
      if (asked === DECLINED_IN_APP || (asked === 'true' && Platform.OS === 'android')) return;
      if (asked) {
        // The phone asks only once, but its settings may allow notifications by now.
        try {
          if (!(await hasNotificationPermission()) || cancelled) return;
          const token = await getAndStorePushToken();
          if (token) await registerPushTokenWithBackend(token, userId);
        } catch (err) {
          console.warn('[notifications] Registration after a change in settings failed:', err);
        }
        return;
      }

      // Wait for auth modal dismissal animation to settle
      await new Promise<void>((resolve) => {
        requestIdleCallback(() => resolve(), { timeout: 1000 });
      });
      await waitForEndOfReport();
      if (cancelled) return;

      // Double-tap guard. Only now, because a renewed session starts this again meanwhile.
      if (promptingRef.current) return;
      promptingRef.current = true;

      // Pre-permission alert
      Alert.alert(
        Localization.notifications.permissionTitle,
        Localization.notifications.permissionMessage,
        [
          {
            text: Localization.notifications.permissionDeny,
            style: 'cancel',
            onPress: () => {
              promptingRef.current = false;
              if (cancelled) return;
              void AsyncStorage.setItem(
                PUSH_PERMISSION_ASKED_KEY,
                DECLINED_IN_APP,
              ).catch((err: unknown) => {
                console.warn('[notifications] Failed to persist permission-asked flag:', err);
              });
            },
          },
          {
            text: Localization.notifications.permissionAllow,
            onPress: async () => {
              if (cancelled) {
                promptingRef.current = false;
                return;
              }
              try {
                const granted = await requestNotificationPermission();
                if (!granted) {
                  Alert.alert(
                    Localization.notifications.permissionDeniedTitle,
                    Localization.notifications.permissionDeniedMessage,
                  );
                  void AsyncStorage.setItem(
                    PUSH_PERMISSION_ASKED_KEY,
                    REFUSED_IN_SYSTEM,
                  ).catch((err: unknown) => {
                    console.warn('[notifications] Failed to persist permission-asked flag:', err);
                  });
                  return;
                }
                const token = await getAndStorePushToken();
                if (token) {
                  try {
                    await registerPushTokenWithBackend(token, userId);
                  } catch (err) {
                    console.warn('[notifications] Backend registration failed:', err);
                    // Don't set asked flag — allow retry on next sign-in
                    return;
                  }
                }
                // Set flag whether or not token was acquired — OS permission was granted
                void AsyncStorage.setItem(
                  PUSH_PERMISSION_ASKED_KEY,
                  'true',
                ).catch((err: unknown) => {
                  console.warn('[notifications] Failed to persist permission-asked flag:', err);
                });
              } catch (error) {
                console.warn('[notifications] Setup failed:', error);
                Alert.alert(
                  Localization.notifications.registrationFailedTitle,
                  Localization.notifications.registrationFailed,
                );
                // Do NOT set PUSH_PERMISSION_ASKED_KEY — allow retry on next login
              } finally {
                promptingRef.current = false;
              }
            },
          },
        ],
        { cancelable: false },
      );
    };

    void setup();

    return () => {
      cancelled = true;
    };
  }, [session, waitForEndOfReport]);

  // Sign-out: clear local notification state (backend deregistration happens
  // before signOut via deregisterAndCleanupPushToken while auth token is valid)
  useEffect(() => {
    if (prevSessionRef.current && session === null) {
      void clearStoredPushToken();
      void AsyncStorage.removeItem(PUSH_PERMISSION_ASKED_KEY).catch((err: unknown) => {
        console.warn('[notifications] Failed to clear permission-asked flag on sign-out:', err);
      });
      promptingRef.current = false;
      setBadgeCount(0);
    }
    prevSessionRef.current = session;
  }, [session]);

  // Foreground notification listener → increment badge (only when signed in)
  useEffect(() => {
    const sub = Notifications.addNotificationReceivedListener(() => {
      if (sessionRef.current) {
        setBadgeCount((prev) => {
          const next = prev + 1;
          void Notifications.setBadgeCountAsync(Math.min(next, 99));
          return next;
        });
      }
    });
    return () => sub.remove();
  }, []);

  // Tap listener → route to screen
  useEffect(() => {
    let cancelled = false;

    const handledIds = new Set<string>();

    const sub = Notifications.addNotificationResponseReceivedListener(
      (response) => {
        const id = response.notification.request.identifier;
        if (handledIds.has(id)) return;
        handledIds.add(id);
        if (!sessionRef.current) return;
        const route = parseNotificationRoute(
          response.notification.request.content,
        );
        if (route) {
          navigateFromNotification(route);
        }
      },
    );

    // Handle killed-state launch (deferred per S21 pattern)
    let frameId: number | undefined;
    if (Platform.OS !== 'web') {
      frameId = requestAnimationFrame(() => {
        if (cancelled) return;
        try {
          const response = Notifications.getLastNotificationResponse();
          if (response) {
            const id = response.notification.request.identifier;
            if (!handledIds.has(id)) {
              handledIds.add(id);
              if (sessionRef.current) {
                const route = parseNotificationRoute(
                  response.notification.request.content,
                );
                if (route) navigateFromNotification(route);
              } else {
                // Session not yet restored — defer until sign-in effect runs
                coldStartResponseRef.current = response;
              }
            }
          }
        } catch (error) {
          console.warn('[notifications] Failed to handle cold-start notification:', error);
        }
      });
    }

    return () => {
      cancelled = true;
      sub.remove();
      if (frameId !== undefined) cancelAnimationFrame(frameId);
    };
  }, []);

  return { badgeCount, clearBadge };
}
