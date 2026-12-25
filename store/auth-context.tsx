import { setTokenGetter } from '@/services/api-client';
import {
  getSession,
  onAuthStateChange,
  signInWithEmail,
  signOut as authSignOut,
  signUp as authSignUp,
} from '@/services/auth';
import type { Session, User } from '@supabase/supabase-js';
import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';

type AuthContextValue = {
  session: Session | null;
  user: User | null;
  loading: boolean;
  signIn: typeof signInWithEmail;
  signUp: typeof authSignUp;
  signOut: typeof authSignOut;
  requireAuth: (callback: () => void) => void;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const queryClient = useQueryClient();

  useEffect(() => {
    getSession()
      .then(({ data, error }) => {
        if (error) {
          console.warn('[auth] Failed to restore session:', error.message);
        }
        setSession(data.session);
      })
      .catch((error) => {
        console.warn('[auth] Unexpected error restoring session:', error);
        setSession(null);
      })
      .finally(() => {
        setLoading(false);
      });

    const { data: subscription } = onAuthStateChange(async (event, newSession) => {
      setSession(newSession);

      if (event === 'SIGNED_OUT') {
        // The lists on screen stay: they would not notice, and are loaded again below.
        queryClient.removeQueries({
          predicate: (query) => query.queryKey[0] !== 'issues' || !query.isActive(),
        });
      }
    });

    return () => subscription.subscription.unsubscribe();
  }, [queryClient]);

  useEffect(() => {
    setTokenGetter(() => session?.access_token ?? null);
    return () => setTokenGetter(null);
  }, [session]);

  // Votes and blocked users depend on who asks, so what was loaded for someone
  // else, or before the session, is loaded again. Requests still running are cancelled first, because
  // a first load would otherwise finish without the token and count as fresh.
  // Must stay below the effect that sets the token.
  const userId = session?.user.id;
  const loadedFor = useRef(userId);
  useEffect(() => {
    const previousId = loadedFor.current;
    if (previousId === userId) return;
    loadedFor.current = userId;
    // A reset link can sign in another account without signing out the first.
    if (previousId && userId) {
      void queryClient.resetQueries({
        predicate: (query) => query.queryKey[0] !== 'issues' || !query.isActive(),
      });
    }
    void queryClient
      .cancelQueries({ queryKey: ['issues'] })
      .then(() => queryClient.invalidateQueries({ queryKey: ['issues'] }));
  }, [userId, queryClient]);

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      user: session?.user ?? null,
      loading,
      signIn: signInWithEmail,
      signUp: authSignUp,
      signOut: authSignOut,
      requireAuth: (callback: () => void) => {
        if (session) {
          callback();
        } else {
          try {
            router.push('/login');
          } catch (err) {
            console.warn('[auth] requireAuth navigation failed:', err);
          }
        }
      },
    }),
    [session, loading],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
