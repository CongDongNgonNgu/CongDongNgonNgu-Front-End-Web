import { StrictMode } from 'react';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { AuthApi } from './auth-api';
import { AuthProvider, useAuth, type AuthContextValue } from './AuthProvider';
import type { AuthSession, AuthUser } from './auth.types';
afterEach(() => { cleanup(); vi.restoreAllMocks(); });
const user = (id: string): AuthUser => ({ id, email: 'synthetic@test.invalid', displayName: id, status: 'ACTIVE', emailVerified: true, roles: ['MEMBER'] });
const session = (id: string): AuthSession => ({ user: user(id), accessToken: 'synthetic', expiresIn: 900 });
function deferred<T>() { let resolve!: (value: T) => void, reject!: (error: unknown) => void; const promise = new Promise<T>((yes,no) => { resolve = yes; reject = no; }); return { promise,resolve,reject }; }
let context: AuthContextValue;
function Probe() { context = useAuth(); return <output>{context.status + ':' + (context.user?.id ?? 'none')}</output>; }
function api() { const source = new AuthApi(); vi.spyOn(source,'getProviders').mockResolvedValue({ providers: [] }); vi.spyOn(source,'login').mockResolvedValue(session('B')); return source; }
it('deduplicates StrictMode bootstrap but ignores its completion after explicit login', async () => {
  const source = api(), initial = deferred<AuthUser|null>(); const bootstrap = vi.spyOn(source,'bootstrap').mockReturnValue(initial.promise);
  render(<StrictMode><AuthProvider api={source}><Probe/></AuthProvider></StrictMode>);
  await act(async () => { await context.login({ email: 'B', password: 'synthetic' }); });
  await act(async () => { initial.resolve(null); await initial.promise; });
  expect(screen.getByText('authenticated:B')).toBeInTheDocument();expect(bootstrap).toHaveBeenCalledOnce();
});
it('does not let an old logout finally clear a later login', async () => {
  const source = api(), pending = deferred<void>();vi.spyOn(source,'bootstrap').mockResolvedValue(user('A'));vi.spyOn(source,'logout').mockReturnValue(pending.promise);
  render(<AuthProvider api={source}><Probe/></AuthProvider>);await screen.findByText('authenticated:A');
  let logout!: Promise<void>;act(() => { logout = context.logout().catch(() => undefined); });
  await act(async () => { await context.login({ email: 'B', password: 'synthetic' }); });
  await act(async () => { pending.reject(new Error('old failure')); await logout; });
  expect(screen.getByText('authenticated:B')).toBeInTheDocument();
});
it('does not let an old refresh rejection clear a later login', async () => {
  const source = api(), pending = deferred<AuthSession>();vi.spyOn(source,'bootstrap').mockResolvedValue(user('A'));vi.spyOn(source,'refreshAccess').mockReturnValue(pending.promise);
  render(<AuthProvider api={source}><Probe/></AuthProvider>);await screen.findByText('authenticated:A');
  let refresh!: Promise<unknown>;act(() => { refresh = context.refresh().catch(() => undefined); });
  await act(async () => { await context.login({ email: 'B', password: 'synthetic' }); });
  await act(async () => { pending.reject(new Error('old failure')); await refresh; });
  expect(screen.getByText('authenticated:B')).toBeInTheDocument();
});
it('masks a retired API owner immediately and ignores its late bootstrap', async () => {
  const first = api(), second = api(), old = deferred<AuthUser|null>(), next = deferred<AuthUser|null>();
  vi.spyOn(first,'bootstrap').mockReturnValue(old.promise);const bootstrap = vi.spyOn(second,'bootstrap').mockReturnValue(next.promise);
  const view = render(<AuthProvider api={first}><Probe/></AuthProvider>);
  view.rerender(<AuthProvider api={second}><Probe/></AuthProvider>);
  await act(async () => { old.resolve(user('A')); await old.promise; });
  expect(screen.queryByText('authenticated:A')).not.toBeInTheDocument();
  await act(async () => { next.resolve(user('B')); await next.promise; });
  await waitFor(() => expect(screen.getByText('authenticated:B')).toBeInTheDocument());expect(bootstrap).toHaveBeenCalledOnce();
});
