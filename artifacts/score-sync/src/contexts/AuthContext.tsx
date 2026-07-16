import React, { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import { User, AuthResult } from '@workspace/api-client-react/src/generated/api.schemas';
import { useLocation } from 'wouter';

interface AuthContextType {
  user: User | null;
  token: string | null;
  login: (result: AuthResult) => void;
  logout: () => void;
  isAuthenticated: boolean;
  isDirector: boolean;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [, setLocation] = useLocation();

  useEffect(() => {
    const storedUser = localStorage.getItem('scoresync_user');
    const storedToken = localStorage.getItem('scoresync_token');
    if (storedUser && storedToken) {
      setUser(JSON.parse(storedUser));
      setToken(storedToken);
    }
  }, []);

  const login = (result: AuthResult) => {
    setUser(result.user);
    setToken(result.token);
    localStorage.setItem('scoresync_user', JSON.stringify(result.user));
    localStorage.setItem('scoresync_token', result.token);
  };

  const logout = () => {
    setUser(null);
    setToken(null);
    localStorage.removeItem('scoresync_user');
    localStorage.removeItem('scoresync_token');
    setLocation('/login');
  };

  return (
    <AuthContext.Provider value={{ 
      user, 
      token, 
      login, 
      logout, 
      isAuthenticated: !!user,
      isDirector: user?.role === 'director'
    }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
