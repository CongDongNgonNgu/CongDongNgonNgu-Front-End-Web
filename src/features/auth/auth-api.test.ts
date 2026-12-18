import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiClientError, apiClient } from '../../services/api-client';
import { AuthApi } from './auth-api';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  document.cookie = 'cdn_csrf=; Max-Age=0; path=/';
});

const session = {
  user: {
    id: 'user-1',
    email: 'learner@example.com',
    displayName: 'Learner',
    status: 'ACTIVE' as const,
    emailVerified: true,
    roles: ['MEMBER'],
  },
  accessToken: 'access-token',
  expiresIn: 900,
};

describe('AuthApi', () => {
  it('deduplicates concurrent refresh requests', async () => {
    let resolveRefresh!: (value: typeof session) => void;
    const refresh = new Promise<typeof session>((resolve) => {
      resolveRefresh = resolve;
    });
    const request = vi.spyOn(apiClient, 'request').mockImplementation((path) => {
      if (path === '/auth/refresh') return refresh;
      return Promise.reject(new Error('unexpected request'));
    });
    const api = new AuthApi();
    const first = api.refreshAccess();
    const second = api.refreshAccess();
    resolveRefresh(session);
    await expect(Promise.all([first, second])).resolves.toEqual([session, session]);
    expect(request).toHaveBeenCalledOnce();
  });

  it('hydrates the user after a refresh response without a user payload', async () => {
    const request = vi.spyOn(apiClient, 'request')
      .mockResolvedValueOnce({ accessToken: 'access-token', expiresIn: 900 })
      .mockResolvedValueOnce(session.user);
    const api = new AuthApi();

    await expect(api.refreshAccess()).resolves.toEqual(session);
    expect(request).toHaveBeenNthCalledWith(2, '/auth/me', expect.objectContaining({
      credentials: 'include',
      headers: expect.any(Headers),
    }));
  });

  it('retries one protected request after an expired access token', async () => {
    const request = vi.spyOn(apiClient, 'request')
      .mockRejectedValueOnce(new ApiClientError('expired', 401, 'AUTH_SESSION_EXPIRED'))
      .mockResolvedValueOnce(session)
      .mockResolvedValueOnce(session.user);
    const api = new AuthApi();
    await expect(api.login({ email: 'learner@example.com', password: 'long enough password' })).rejects.toThrow();
    request.mockReset();
    request
      .mockRejectedValueOnce(new ApiClientError('expired', 401, 'AUTH_SESSION_EXPIRED'))
      .mockResolvedValueOnce(session)
      .mockResolvedValueOnce(session.user);
    await expect(api.getMe()).resolves.toEqual(session.user);
    expect(request).toHaveBeenCalledTimes(3);
  });

  it('clears the in-memory access token when refresh fails', async () => {
    const request = vi.spyOn(apiClient, 'request')
      .mockResolvedValueOnce(session)
      .mockRejectedValueOnce(new ApiClientError('expired', 401, 'AUTH_SESSION_EXPIRED'));
    const api = new AuthApi();
    await api.login({ email: 'learner@example.com', password: 'long enough password' });

    await expect(api.refreshAccess()).rejects.toMatchObject({ code: 'AUTH_SESSION_EXPIRED' });
    expect(api.getAccessTokenForTests()).toBeNull();
    expect(request).toHaveBeenCalledTimes(2);
  });

  it('sends credentials and the readable CSRF cookie on mutations', async () => {
    document.cookie = 'cdn_csrf=csrf-value; path=/';
    const request = vi.spyOn(apiClient, 'request').mockResolvedValue({ sent: true });
    const api = new AuthApi();
    await api.forgotPassword('learner@example.com');
    expect(request).toHaveBeenCalledWith(
      '/auth/forgot-password',
      expect.objectContaining({
        credentials: 'include',
        headers: expect.any(Headers),
      }),
    );
    const init = request.mock.calls[0][1] as RequestInit;
    expect(new Headers(init.headers).get('X-CSRF-Token')).toBe('csrf-value');
  });

  it('refreshes after OAuth using API CSRF instead of a stale apex cookie', async () => {
    vi.stubEnv('VITE_API_BASE_URL', 'https://api.example.test/api/v1');
    document.cookie = 'cdn_csrf=stale-apex-cookie; path=/';
    const request = vi.spyOn(apiClient, 'request')
      .mockResolvedValueOnce({ csrfToken: 'api-host-token' }).mockResolvedValueOnce(session);
    const api = new AuthApi();
    await expect(api.refreshAccess()).resolves.toEqual(session);
    expect(request.mock.calls[0][0]).toBe('/auth/csrf');
    expect(request.mock.calls[0][1]).toMatchObject({ credentials: 'include', cache: 'no-store' });
    expect(new Headers(request.mock.calls[1][1]?.headers).get('X-CSRF-Token')).toBe('api-host-token');
    expect(api.getAccessToken()).toBe(session.accessToken);
  });

  it('retrieves the rotated token for logout and supports reload bootstrap', async () => {
    vi.stubEnv('VITE_API_BASE_URL', 'https://api.example.test/api/v1');
    const request = vi.spyOn(apiClient, 'request')
      .mockResolvedValueOnce({ csrfToken: 'callback-token' }).mockResolvedValueOnce(session)
      .mockResolvedValueOnce({ csrfToken: 'rotated-token' }).mockResolvedValueOnce({});
    const api = new AuthApi();
    await expect(api.bootstrap()).resolves.toEqual(session.user);
    await api.logout();
    expect(new Headers(request.mock.calls[3][1]?.headers).get('X-CSRF-Token')).toBe('rotated-token');
    expect(api.getAccessToken()).toBeNull();
  });

  it('fails closed when cross-origin CSRF delivery is denied', async () => {
    vi.stubEnv('VITE_API_BASE_URL', 'https://api.example.test/api/v1');
    const request = vi.spyOn(apiClient, 'request')
      .mockRejectedValue(new ApiClientError('denied', 403, 'AUTH_CSRF_INVALID'));
    await expect(new AuthApi().bootstrap()).resolves.toBeNull();
    expect(request).toHaveBeenCalledOnce();
    expect(request.mock.calls[0][0]).toBe('/auth/csrf');
  });

  it('allows password login to replace legacy host cookies without a CSRF bootstrap', async () => {
    vi.stubEnv('VITE_API_BASE_URL', 'https://api.example.test/api/v1');
    const request = vi.spyOn(apiClient, 'request').mockResolvedValue(session);
    const api = new AuthApi();
    await expect(api.login({ email: session.user.email, password: 'local-password' })).resolves.toEqual(session);
    expect(request).toHaveBeenCalledOnce();
    expect(request.mock.calls[0][0]).toBe('/auth/login');
  });

  it('builds the unified Google OAuth redirect from the configured API base', () => {
    vi.stubEnv('VITE_API_BASE_URL', 'https://auth.example.test/api/v1');
    const api = new AuthApi();
    expect(api.getOAuthStartUrl('google')).toBe(
      'https://auth.example.test/api/v1/auth/oauth/google/start',
    );
  });

  it('reads a public profile through the profile projection endpoint', async () => {
    const publicProfile = {
      scope: 'public' as const,
      user: { id: 'user-2', displayName: 'Public learner' },
      languages: [],
      goals: [],
      skills: [],
      interests: [],
    };
    const request = vi.spyOn(apiClient, 'request').mockResolvedValue(publicProfile);
    const api = new AuthApi();

    await expect(api.getPublicProfile('user-2')).resolves.toEqual(publicProfile);
    expect(request).toHaveBeenCalledWith('/profiles/user-2', expect.objectContaining({
      credentials: 'include',
    }));
  });

  it('reads private learning and reputation projections through protected endpoints', async () => {
    const learning = {
      totalXp: 10,
      currentStreak: 1,
      longestStreak: 1,
      streakTimezone: 'UTC',
      activeDays: [],
      milestones: [],
      recentQualifyingActivity: [],
    };
    const community = {
      communityReputation: 5,
      contributorLevel: {
        id: 'HELPER',
        title: 'Helper',
        minReputation: 5,
        nextLevel: null,
      },
      badges: [],
      activeContributionCount: 1,
    };
    const request = vi.spyOn(apiClient, 'request')
      .mockResolvedValueOnce(learning)
      .mockResolvedValueOnce(community);
    const api = new AuthApi();

    await expect(api.getLearningProgress()).resolves.toEqual(learning);
    await expect(api.getContributorProgress()).resolves.toEqual(community);
    expect(request).toHaveBeenNthCalledWith(1, '/learning/progress', expect.objectContaining({ credentials: 'include' }));
    expect(request).toHaveBeenNthCalledWith(2, '/reputation/progress', expect.objectContaining({ credentials: 'include' }));
  });
});

function deferred<T>() {
  let resolve!: (value: T) => void, reject!: (reason: unknown) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
const otherSession = { ...session, accessToken: 'other-access', user: { ...session.user, id: 'user-2' } };
const expired = () => new ApiClientError('expired', 401, 'AUTH_SESSION_EXPIRED');

describe('AuthApi identity custody', () => {
  it('never replays an old protected body after login retires its identity during refresh', async () => {
    const refresh = deferred<typeof session>();
    const protectedCalls: RequestInit[] = [];
    const request = vi.spyOn(apiClient, 'request').mockImplementation(async (path, init) => {
      if (path === '/auth/login') return JSON.parse(String(init?.body)).email === 'other' ? otherSession : session;
      if (path === '/auth/refresh') return refresh.promise;
      protectedCalls.push(init ?? {}); throw expired();
    });
    const api = new AuthApi(); await api.login({ email: 'first', password: 'test' });
    const outcome = api.requestProtected('/private-parent', { method: 'POST', body: JSON.stringify({ privateDraft: 'A-only' }) }).catch(error => error);
    await vi.waitFor(() => expect(request.mock.calls.some(([path]) => path === '/auth/refresh')).toBe(true));
    await api.login({ email: 'other', password: 'test' });
    refresh.resolve(session);
    expect(await outcome).toMatchObject({ code: 'AUTH_SESSION_EXPIRED' });
    expect(protectedCalls).toHaveLength(1);
    expect(api.getAccessToken()).toBe(otherSession.accessToken);
  });
  it('does not retry an aborted request after its shared refresh settles', async () => {
    const refresh = deferred<typeof session>();let calls = 0;
    const request = vi.spyOn(apiClient, 'request').mockImplementation(async path => {
      if (path === '/auth/login') return session;
      if (path === '/auth/refresh') return refresh.promise;
      if (++calls === 1) throw expired();
      return { accepted: true };
    });
    const api = new AuthApi();await api.login({ email: 'first', password: 'test' });
    const abort = new AbortController();
    const outcome = api.requestProtected('/private-parent', { method: 'POST', body: '{}', signal: abort.signal }).catch(error => error);
    await vi.waitFor(() => expect(request.mock.calls.some(([path]) => path === '/auth/refresh')).toBe(true));
    abort.abort();refresh.resolve(session);
    expect(await outcome).toMatchObject({ name: 'AbortError' });expect(calls).toBe(1);
  });
  it('does not clear a new login when an old bootstrap refresh fails', async () => {
    const refresh = deferred<typeof session>();
    vi.spyOn(apiClient, 'request').mockImplementation(async path => path === '/auth/login' ? otherSession : refresh.promise);
    const api = new AuthApi(), bootstrap = api.bootstrap();
    await api.login({ email: 'other', password: 'test' });refresh.reject(expired());
    await bootstrap;expect(api.getAccessToken()).toBe(otherSession.accessToken);
  });
  it('does not clear a new login when an earlier logout completes', async () => {
    const logout = deferred<object>();let logins = 0;
    const request = vi.spyOn(apiClient, 'request').mockImplementation(async path => path === '/auth/login' ? (++logins === 1 ? session : otherSession) : logout.promise);
    const api = new AuthApi();await api.login({ email: 'first', password: 'test' });
    const pending = api.logout();await vi.waitFor(() => expect(request.mock.calls.some(([path]) => path === '/auth/logout')).toBe(true));
    await api.login({ email: 'other', password: 'test' });logout.resolve({});await pending;
    expect(api.getAccessToken()).toBe(otherSession.accessToken);
  });
  it('coalesces same-user token rotation and retries each original request exactly once', async () => {
    const refresh = deferred<typeof session>(), counts = new Map<string, number>();
    const request = vi.spyOn(apiClient, 'request').mockImplementation(async (path, init) => {
      if (path === '/auth/login') return session;
      if (path === '/auth/refresh') return refresh.promise;
      const count = (counts.get(path) ?? 0) + 1;counts.set(path, count);
      if (count === 1) throw expired();
      return { authorization: new Headers(init?.headers).get('Authorization'), body: init?.body };
    });
    const api = new AuthApi();await api.login({ email: 'first', password: 'test' });
    const first = api.requestProtected('/first', { method: 'POST', body: 'first-body' });
    const second = api.requestProtected('/second', { method: 'POST', body: 'second-body' });
    await vi.waitFor(() => expect(request.mock.calls.filter(([path]) => path === '/auth/refresh')).toHaveLength(1));
    refresh.resolve({ ...session, accessToken: 'rotated' });
    expect(await Promise.all([first,second])).toEqual([{ authorization: 'Bearer rotated', body: 'first-body' }, { authorization: 'Bearer rotated', body: 'second-body' }]);
    expect([...counts.values()]).toEqual([2,2]);
  });
  it('rejects a protected mutation retired while awaiting cross-origin CSRF delivery', async () => {
    vi.stubEnv('VITE_API_BASE_URL', 'https://api.example.test/api/v1');
    const csrf = deferred<{ csrfToken: string }>();let logins = 0;
    const request = vi.spyOn(apiClient, 'request').mockImplementation(async path => {
      if (path === '/auth/login') return ++logins === 1 ? session : otherSession;
      if (path === '/auth/csrf') return csrf.promise;
      return { accepted: true };
    });
    const api = new AuthApi();await api.login({ email: 'first', password: 'test' });
    const outcome = api.requestProtected('/private-parent', { method: 'POST', body: 'A-only' }).catch(error => error);
    await vi.waitFor(() => expect(request.mock.calls.some(([path]) => path === '/auth/csrf')).toBe(true));
    await api.login({ email: 'other', password: 'test' });csrf.resolve({ csrfToken: 'fresh' });
    expect(await outcome).toMatchObject({ code: 'AUTH_SESSION_EXPIRED' });
    expect(request.mock.calls.some(([path]) => path === '/private-parent')).toBe(false);
  });
});

it('never publishes a changed-user refresh token or replays the old body', async () => {
  const tokens: (string|null)[] = [];
  const request = vi.spyOn(apiClient, 'request').mockImplementation(async path => {
    if (path === '/auth/login') return session;
    if (path === '/auth/refresh') return { accessToken: 'foreign-candidate', expiresIn: 900 };
    if (path === '/auth/me') { tokens.push(api.getAccessToken()); return otherSession.user; }
    throw expired();
  });
  const api = new AuthApi();await api.login({ email: 'first', password: 'test' });
  await expect(api.requestProtected('/private-parent', { method: 'POST', body: 'A-only' })).rejects.toMatchObject({ code: 'AUTH_SESSION_EXPIRED' });
  expect(tokens).toEqual([session.accessToken]);expect(api.getAccessToken()).toBeNull();
  expect(request.mock.calls.filter(([path]) => path === '/private-parent')).toHaveLength(1);
});
it('does not let a retired refresh completion release a newer coalesced refresh', async () => {
  const old = deferred<typeof session>(), current = deferred<typeof session>();let refreshes = 0, logins = 0;
  vi.spyOn(apiClient, 'request').mockImplementation(async path => {
    if (path === '/auth/login') return ++logins === 1 ? session : otherSession;
    if (path === '/auth/refresh') return ++refreshes === 1 ? old.promise : current.promise;
    throw new Error('unexpected request');
  });
  const api = new AuthApi();await api.login({ email: 'first', password: 'test' });
  const retired = api.refreshAccess().catch(error => error);
  await api.login({ email: 'other', password: 'test' });
  const first = api.refreshAccess();old.resolve(session);await retired;
  const second = api.refreshAccess();expect(refreshes).toBe(2);
  current.resolve(otherSession);await expect(Promise.all([first,second])).resolves.toEqual([otherSession,otherSession]);
});

it('ignores a retired login response when a later explicit login completes first', async () => {
  const old = deferred<typeof session>();let logins = 0;
  vi.spyOn(apiClient,'request').mockImplementation(async () => ++logins === 1 ? old.promise : otherSession);
  const api = new AuthApi(), first = api.login({ email:'first',password:'test' }).catch(error => error);
  await api.login({ email:'other',password:'test' });old.resolve(session);
  expect(await first).toMatchObject({code:'AUTH_SESSION_EXPIRED'});
  expect(api.getAccessToken()).toBe(otherSession.accessToken);
});

it('rejects coalesced refresh consumers retired by explicit login', async () => {
  const refresh = deferred<typeof session>();let logins = 0;
  vi.spyOn(apiClient,'request').mockImplementation(async path => path === '/auth/login' ? (++logins === 1 ? session : otherSession) : refresh.promise);
  const api = new AuthApi();await api.login({email:'first',password:'test'});
  const first = api.refreshAccess().catch(error => error), waiter = api.refreshAccess().catch(error => error);
  await api.login({email:'other',password:'test'});refresh.resolve(session);
  for (const outcome of await Promise.all([first,waiter])) expect(outcome).toMatchObject({code:'AUTH_SESSION_EXPIRED'});
  expect(api.getAccessToken()).toBe(otherSession.accessToken);
});
