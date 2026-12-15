import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ApiClientError } from '../../services/api-client';
import { AuthApi, authApi } from './auth-api';
import type { AuthUser, ProviderCapability } from './auth.types';

export type AuthStatus = 'loading' | 'authenticated' | 'unauthenticated';

export interface AuthContextValue {
  api: AuthApi;
  status: AuthStatus;
  user: AuthUser | null;
  providers: ProviderCapability[];
  login: (input: { email: string; password: string }) => Promise<AuthUser>;
  logout: () => Promise<void>;
  refresh: () => Promise<AuthUser>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

interface AuthOwner { action: number; bootstrap: Promise<void> | null }
const retired = () => new ApiClientError('Session expired', 401, 'AUTH_SESSION_EXPIRED');

export function AuthProvider({ children, api = authApi }: { children: ReactNode; api?: AuthApi }) {
  const owner = useMemo<AuthOwner>(() => ({ action: 0, bootstrap: null }), [api]);
  const currentOwner = useRef(owner);
  currentOwner.current = owner;
  const [state, setState] = useState<{ owner: AuthOwner; status: AuthStatus; user: AuthUser | null }>(
    { owner, status: 'loading', user: null });
  const [capabilities, setCapabilities] = useState<{ owner: AuthOwner; providers: ProviderCapability[] }>({ owner, providers: [] });

  useEffect(() => {
    if (!owner.bootstrap) {
      const action = owner.action;
      owner.bootstrap = Promise.all([
        api.bootstrap(),
        api.getProviders().catch(() => ({ providers: [] })),
      ]).then(([user, capability]) => {
        if (currentOwner.current !== owner) return;
        setCapabilities({ owner, providers: capability.providers });
        if (owner.action === action)
          setState({ owner, user, status: user ? 'authenticated' : 'unauthenticated' });
      });
    }
  }, [api, owner]);

  const login = useCallback(async (input: { email: string; password: string }) => {
    if (currentOwner.current !== owner) throw retired();
    const action = ++owner.action;
    setState({ owner, user: null, status: 'loading' });
    try {
      const session = await api.login(input);
      if (currentOwner.current !== owner || owner.action !== action) throw retired();
      setState({ owner, user: session.user, status: 'authenticated' });
      return session.user;
    } catch (error) {
      if (currentOwner.current === owner && owner.action === action)
        setState({ owner, user: null, status: 'unauthenticated' });
      throw error;
    }
  }, [api, owner]);

  const logout = useCallback(async () => {
    if (currentOwner.current !== owner) throw retired();
    ++owner.action;
    // Retire private UI immediately; late completion owns no later login state.
    setState({ owner, user: null, status: 'unauthenticated' });
    await api.logout();
  }, [api, owner]);

  const refresh = useCallback(async () => {
    if (currentOwner.current !== owner) throw retired();
    const action = owner.action;
    try {
      const session = await api.refreshAccess();
      if (currentOwner.current !== owner || owner.action !== action) throw retired();
      setState({ owner, user: session.user, status: 'authenticated' });
      return session.user;
    } catch (error) {
      if (currentOwner.current === owner && owner.action === action)
        setState({ owner, user: null, status: 'unauthenticated' });
      throw error;
    }
  }, [api, owner]);

  const status = state.owner === owner ? state.status : 'loading';
  const user = state.owner === owner ? state.user : null;
  const providers = capabilities.owner === owner ? capabilities.providers : [];
  const value = useMemo(
    () => ({ api, status, user, providers, login, logout, refresh }),
    [api, status, user, providers, login, logout, refresh],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider');
  return context;
}

export function useOptionalAuth(): AuthContextValue | null {
  return useContext(AuthContext);
}
