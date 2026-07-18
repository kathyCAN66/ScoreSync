import React, { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import { supabase } from '@/lib/supabase';
import { setAuthSessionRefresher, setAuthTokenGetter } from '@workspace/api-client-react';
import { useLocation } from 'wouter';
import { toast } from 'sonner';

// ── Types ──────────────────────────────────────────────────────────────────

export type UserRole = 'director' | 'musician';

export interface AppUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  avatarUrl: string | null;
}

interface AuthContextType {
  user: AppUser | null;
  isAuthenticated: boolean;
  isDirector: boolean;
  /** True while the Supabase session or its profile is being resolved. */
  isLoading: boolean;
  profileError: string | null;
  signUp: (email: string, password: string, name: string, role: UserRole) => Promise<{ needsConfirmation: boolean }>;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
}

// ── Context ─────────────────────────────────────────────────────────────────

const AuthContext = createContext<AuthContextType | undefined>(undefined);

// ── Provider ─────────────────────────────────────────────────────────────────

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AppUser | null>(null);
  const [hasSession, setHasSession] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [, setLocation] = useLocation();

  // Every request reads Supabase's current session rather than a token saved at
  // login time. This includes tokens renewed by TOKEN_REFRESHED events.
  useEffect(() => {
    setAuthTokenGetter(async () => {
      const { data } = await supabase.auth.getSession();
      return data.session?.access_token ?? null;
    });
    setAuthSessionRefresher(async () => {
      const { data, error } = await supabase.auth.refreshSession();
      if (!error && data.session) return data.session.access_token;

      setUser(null);
      setHasSession(false);
      setProfileError(null);
      toast.error('Your session has expired. Please log in again.');
      setLocation('/login');
      return null;
    });
    return () => {
      setAuthTokenGetter(null);
      setAuthSessionRefresher(null);
    };
  }, [setLocation]);

  // ── Profile helpers ──────────────────────────────────────────────────────

  /** Fetch a profile row from the `profiles` table. Returns null if missing. */
  async function fetchProfile(userId: string, userEmail: string): Promise<AppUser | null> {
    const { data, error } = await supabase
      .from('profiles')
      .select('name, role, avatar_url')
      .eq('id', userId)
      .single();

    if (error || !data) return null;

    const p = data as { name: string; role: string; avatar_url: string | null };
    return {
      id: userId,
      email: userEmail,
      name: p.name,
      role: p.role as UserRole,
      avatarUrl: p.avatar_url,
    };
  }

  /**
   * Create a profile row from user_metadata.
   * Used after email confirmation when the profile couldn't be inserted at
   * signup time (no session → RLS would block it).
   */
  async function createProfileFromMetadata(
    userId: string,
    email: string,
    metadata: Record<string, unknown>,
  ): Promise<AppUser | null> {
    const name = (metadata['name'] as string) ?? '';
    const role = (metadata['role'] as string) ?? 'musician';

    if (!name) return null;

    const { error } = await supabase.from('profiles').insert({
      id: userId,
      email,
      name,
      role,
      avatar_url: null,
    });

    // A database trigger may have created the same profile between the read
    // above and this recovery attempt. In either case, read the persisted row
    // so the app uses the selected metadata rather than a local approximation.
    if (error && error.code !== '23505') {
      console.error('[AuthContext] Failed to create profile from metadata:', error.message);
      return null;
    }

    return fetchProfile(userId, email);
  }

  // ── Auth state listener ───────────────────────────────────────────────────

  useEffect(() => {
    // onAuthStateChange fires immediately with the existing session (or null),
    // so it doubles as the session-hydration mechanism on page load.
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      // Keep session state in sync immediately when Supabase renews a token;
      // profile data is unchanged, so no additional profile query is needed.
      if (event === 'TOKEN_REFRESHED') {
        setHasSession(!!session?.user);
        return;
      }
      // Do not await Supabase calls inside its auth-state callback: profile
      // hydration uses the same client and can block this notification.
      window.setTimeout(async () => {
        // A credential sign-in can resolve before its profile query does. Keep
        // protected routes in their loading state until that query completes.
        setIsLoading(true);
        setHasSession(!!session?.user);
        setProfileError(null);

        if (session?.user) {
          const { id, email = '', user_metadata } = session.user;

          let profile = await fetchProfile(id, email);

          // Profile missing — this happens on the first SIGNED_IN after email
          // confirmation when email confirmation is enabled.  The profile
          // couldn't be inserted at signup time because there was no session
          // (RLS requires auth.uid() = id).  Recover it now from user_metadata.
          if (!profile && user_metadata) {
            profile = await createProfileFromMetadata(id, email, user_metadata);
          }

          if (profile) {
            setUser(profile);
          } else {
            setUser(null);
            setProfileError(
              'Your account is signed in, but its ScoreSync profile could not be loaded. Please contact support.',
            );
          }
        } else {
          setUser(null);
        }

        setIsLoading(false);
      }, 0);
    });

    return () => subscription.unsubscribe();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── Auth actions ─────────────────────────────────────────────────────────

  /**
   * Create a new account.
   *
   * Strategy:
   *  - `name` and `role` are stored in Supabase user_metadata so they survive
   *    email confirmation (the profile can't be inserted until the user has a
   *    session, which only exists after confirmation).
   *  - `emailRedirectTo` is set to the current origin so GoTrue uses a URL
   *    with a valid path (`/`) rather than the project's Site URL default
   *    (`http://localhost:3000` — no trailing slash, fails Go's
   *    `url.ParseRequestURI`, which is the root cause of "Invalid path
   *    specified in request URL").
   *
   * Returns `{ needsConfirmation: true }` when email confirmation is enabled
   * so the caller can show the appropriate UI.
   */
  const signUp = async (
    email: string,
    password: string,
    name: string,
    role: UserRole,
  ): Promise<{ needsConfirmation: boolean }> => {
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        // Store name + role in user_metadata so the profile can be created
        // in onAuthStateChange once the user has a real session.
        data: { name, role },
        // Passing an explicit redirect URL prevents GoTrue from falling back
        // to the project Site URL, which is often `http://localhost:3000`
        // (no path) and causes "Invalid path specified in request URL".
        emailRedirectTo: `${window.location.origin}/`,
      },
    });

    if (error) throw new Error(error.message);
    if (!data.user) throw new Error('Sign-up failed: no user returned.');

    if (data.session) {
      // Email confirmation is DISABLED — user is immediately signed in.
      // onAuthStateChange will fire and create the profile from user_metadata.
      return { needsConfirmation: false };
    } else {
      // Email confirmation is ENABLED — the user needs to verify their email.
      // The profile will be created in onAuthStateChange after confirmation.
      return { needsConfirmation: true };
    }
  };

  const login = async (email: string, password: string): Promise<void> => {
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) throw new Error(error.message);
    if (!data.session) throw new Error('Login failed: no session returned.');

    // Mark the route as authenticated before returning to the login page so
    // its explicit /dashboard navigation cannot race the profile hydrator.
    setHasSession(true);
    setIsLoading(true);
  };

  const logout = async (): Promise<void> => {
    await supabase.auth.signOut();
    setUser(null);
    setHasSession(false);
    setProfileError(null);
    setLocation('/login');
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        isAuthenticated: hasSession,
        isDirector: user?.role === 'director',
        isLoading,
        profileError,
        signUp,
        login,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

// ── Hook ─────────────────────────────────────────────────────────────────────

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
