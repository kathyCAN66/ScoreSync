import React, { createContext, useContext, useState, useEffect, useRef, ReactNode } from 'react';
import { supabase } from '@/lib/supabase';
import { setAuthTokenGetter } from '@workspace/api-client-react';
import { useLocation } from 'wouter';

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
  /** True while the initial Supabase session is being resolved. */
  isLoading: boolean;
  signUp: (email: string, password: string, name: string, role: UserRole) => Promise<void>;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
}

// ── Context ─────────────────────────────────────────────────────────────────

const AuthContext = createContext<AuthContextType | undefined>(undefined);

// ── Provider ─────────────────────────────────────────────────────────────────

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AppUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [, setLocation] = useLocation();

  // Ref so the auth token getter can always read the latest session token
  // without an extra async round-trip to Supabase on every API call.
  const accessTokenRef = useRef<string | null>(null);

  // Register the token getter once — all API client calls will use it.
  useEffect(() => {
    setAuthTokenGetter(() => accessTokenRef.current);
    return () => setAuthTokenGetter(null);
  }, []);

  // ── Fetch profile from the `profiles` table ──────────────────────────────

  async function fetchProfile(userId: string): Promise<AppUser | null> {
    const { data: sbUser } = await supabase.auth.getUser();
    const email = sbUser?.user?.email ?? '';

    const { data: profile, error } = await supabase
      .from('profiles')
      .select('name, role, avatar_url')
      .eq('id', userId)
      .single();

    if (error || !profile) return null;

    const p = profile as { name: string; role: string; avatar_url: string | null };
    return {
      id: userId,
      email,
      name: p.name,
      role: p.role as UserRole,
      avatarUrl: p.avatar_url,
    };
  }

  // ── Listen for auth state changes ────────────────────────────────────────

  useEffect(() => {
    // onAuthStateChange fires immediately with the current session (or null),
    // so we use it as the single source of truth for session hydration.
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      async (_event, session) => {
        accessTokenRef.current = session?.access_token ?? null;

        if (session?.user) {
          const profile = await fetchProfile(session.user.id);
          setUser(profile);
        } else {
          setUser(null);
        }

        setIsLoading(false);
      },
    );

    return () => subscription.unsubscribe();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── Auth actions ─────────────────────────────────────────────────────────

  const signUp = async (
    email: string,
    password: string,
    name: string,
    role: UserRole,
  ): Promise<void> => {
    const { data, error } = await supabase.auth.signUp({ email, password });

    if (error) throw new Error(error.message);
    if (!data.user) throw new Error('Sign-up failed: no user returned.');

    // Insert profile — the auth trigger may not exist, so we do it explicitly.
    const { error: profileError } = await supabase.from('profiles').insert({
      id: data.user.id,
      email,
      name,
      role,
      avatar_url: null,
    });

    if (profileError) {
      // If the insert fails (e.g. duplicate), sign the user back out and surface the error.
      await supabase.auth.signOut();
      throw new Error(profileError.message);
    }
    // onAuthStateChange will fire after signUp and update the user state.
  };

  const login = async (email: string, password: string): Promise<void> => {
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) throw new Error(error.message);
    // onAuthStateChange fires → state updated automatically.
  };

  const logout = async (): Promise<void> => {
    await supabase.auth.signOut();
    setUser(null);
    accessTokenRef.current = null;
    setLocation('/login');
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        isAuthenticated: !!user,
        isDirector: user?.role === 'director',
        isLoading,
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
