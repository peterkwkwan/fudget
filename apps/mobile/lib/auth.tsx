import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { makeRedirectUri } from 'expo-auth-session';
import type { Session, User } from '@supabase/supabase-js';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';

import {
  parseLocalAuthUser,
  shouldKeepLocalIdentity,
  snapshotFromSession,
  type LocalAuthUser,
} from '@/lib/localAuthSnapshot';
import {
  clearLocalAuthSnapshot,
  loadLocalAuthSnapshot,
  saveLocalAuthSnapshot,
} from '@/lib/localAuthSnapshotStore';
import { OFFLINE_TXNS_ENABLED } from '@/lib/offline/flag';
import { logOffline } from '@/lib/offline/log';

import { ensureProfile, type Profile } from './profile';
import { isSupabaseConfigured, supabase } from './supabase';

WebBrowser.maybeCompleteAuthSession();

type AuthContextValue = {
  session: Session | null;
  user: User | null;
  profile: Profile | null;
  loading: boolean;
  configured: boolean;
  signInWithGoogle: () => Promise<{ error: string | null }>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

const redirectTo = makeRedirectUri({
  scheme: 'fudget',
  path: 'auth/callback',
});

/** Parse OAuth tokens from query string or hash fragment. */
function getParamsFromUrl(url: string): Record<string, string> {
  const params: Record<string, string> = {};
  const parsed = Linking.parse(url);
  if (parsed.queryParams) {
    for (const [key, value] of Object.entries(parsed.queryParams)) {
      if (typeof value === 'string') params[key] = value;
    }
  }
  const hashIndex = url.indexOf('#');
  if (hashIndex >= 0) {
    const hash = url.slice(hashIndex + 1);
    for (const part of hash.split('&')) {
      const [rawKey, rawValue] = part.split('=');
      if (!rawKey) continue;
      params[decodeURIComponent(rawKey)] = decodeURIComponent(rawValue ?? '');
    }
  }
  return params;
}

async function createSessionFromUrl(url: string) {
  const params = getParamsFromUrl(url);
  if (params.error || params.error_code) {
    throw new Error(params.error_description || params.error || params.error_code);
  }

  const access_token = params.access_token;
  const refresh_token = params.refresh_token;

  if (!access_token || !refresh_token) {
    return null;
  }

  const { data, error } = await supabase.auth.setSession({
    access_token,
    refresh_token,
  });

  if (error) {
    throw error;
  }

  return data.session;
}

function asAuthUser(user: LocalAuthUser | User): User {
  return user as User;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const explicitSignOutRef = useRef(false);
  const hasSnapshotRef = useRef(false);
  const profileRef = useRef<Profile | null>(null);
  profileRef.current = profile;

  const persistIdentity = useCallback(
    async (nextUser: User, nextProfile: Profile | null) => {
      const localUser = parseLocalAuthUser(nextUser);
      if (!localUser) return;
      hasSnapshotRef.current = true;
      await saveLocalAuthSnapshot(
        snapshotFromSession({ user: localUser, profile: nextProfile })
      );
    },
    []
  );

  const syncProfile = useCallback(
    async (nextUser: User | null) => {
      if (!nextUser) return;
      const next = await ensureProfile(nextUser);
      // Offline / network failure returns null — keep the last good profile.
      if (!next) return;
      setProfile(next);
      await persistIdentity(nextUser, next);
    },
    [persistIdentity]
  );

  useEffect(() => {
    let mounted = true;

    // Splash: restore local identity first so offline cold start does not wait
    // on a JWT refresh that can hang ~30s then clear the session.
    void (async () => {
      const snapshot = await loadLocalAuthSnapshot();
      if (!mounted) return;
      if (snapshot) {
        hasSnapshotRef.current = true;
        setUser(asAuthUser(snapshot.user));
        if (snapshot.profile) setProfile(snapshot.profile);
        setLoading(false);
      }

      const { data } = await supabase.auth.getSession();
      if (!mounted) return;
      if (data.session) {
        setSession(data.session);
        setUser(data.session.user);
        setLoading(false);
        void persistIdentity(
          data.session.user,
          profileRef.current ?? snapshot?.profile ?? null
        );
        void syncProfile(data.session.user);
        return;
      }
      if (!snapshot) setLoading(false);
    })();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (nextSession) {
        explicitSignOutRef.current = false;
        setSession(nextSession);
        setUser(nextSession.user);
        void persistIdentity(nextSession.user, profileRef.current);
        void syncProfile(nextSession.user);
        return;
      }

      setSession(null);
      const keep = shouldKeepLocalIdentity({
        hasSnapshot: hasSnapshotRef.current,
        explicitSignOut: explicitSignOutRef.current,
      });
      if (keep) {
        // Live JWT gone (often offline refresh). Keep local user/profile.
        return;
      }
      if (event === 'SIGNED_OUT' || explicitSignOutRef.current) {
        setUser(null);
        setProfile(null);
      }
    });

    const linkingSub = Linking.addEventListener('url', ({ url }) => {
      void createSessionFromUrl(url).catch((err) => {
        console.warn('[auth] deep link session failed', err);
      });
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
      linkingSub.remove();
    };
  }, [persistIdentity, syncProfile]);

  const signInWithGoogle = useCallback(async () => {
    if (!isSupabaseConfigured) {
      return {
        error:
          'Supabase is not configured. Copy apps/mobile/.env.example to apps/mobile/.env and set EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY.',
      };
    }

    try {
      const { data, error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo,
          skipBrowserRedirect: true,
          queryParams: {
            access_type: 'offline',
            prompt: 'consent',
          },
        },
      });

      if (error) {
        return { error: error.message };
      }

      if (!data?.url) {
        return { error: 'No OAuth URL returned from Supabase.' };
      }

      const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);

      if (result.type !== 'success' || !result.url) {
        return { error: result.type === 'cancel' ? 'Sign-in cancelled.' : 'Sign-in did not complete.' };
      }

      await createSessionFromUrl(result.url);
      return { error: null };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Google sign-in failed.';
      return { error: message };
    }
  }, []);

  const userId = user?.id;
  const signOut = useCallback(async () => {
    explicitSignOutRef.current = true;
    hasSnapshotRef.current = false;
    await clearLocalAuthSnapshot();
    if (OFFLINE_TXNS_ENABLED && userId) {
      try {
        const { clearOfflineUser } = await import('@/lib/offline/syncEngine');
        await clearOfflineUser(userId);
      } catch {
        logOffline('sign-out clear failed', { op: 'clear' });
      }
    }
    await supabase.auth.signOut();
    setSession(null);
    setUser(null);
    setProfile(null);
  }, [userId]);

  const refreshProfile = useCallback(async () => {
    await syncProfile(user);
  }, [user, syncProfile]);

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      user,
      profile,
      loading,
      configured: isSupabaseConfigured,
      signInWithGoogle,
      signOut,
      refreshProfile,
    }),
    [session, user, profile, loading, signInWithGoogle, signOut, refreshProfile]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return ctx;
}

export { redirectTo };
