import { ApiClientError, apiClient, resolveApiBaseUrl } from '../../services/api-client';
import type {
  AuthSession,
  AuthUser,
  ProviderCapabilities,
  RegistrationResult,
  SimpleAuthResult,
} from './auth.types';
import type { LanguageCatalogItem, OwnProfile, ProfileUpdateInput } from '../onboarding/onboarding.types';
import type { PublicProfile } from '../passport/passport.types';
import type {
  CommunityReputationProgress,
  LearningProgress,
} from '../passport/passport-progress.types';

type JsonValue = object;
type RefreshResponse = Pick<AuthSession, 'accessToken' | 'expiresIn'> &
  Partial<Pick<AuthSession, 'user'>>;

export class AuthApi {
  private accessToken: string | null = null;
  private userId: string | null = null;
  private identityEpoch = 0;

  private retireIdentity(): number {
    ++this.identityEpoch;
    this.accessToken = null;
    this.userId = null;
    this.refreshPromise = null;
    return this.identityEpoch;
  }

  private assertCurrent(epoch: number | undefined, signal?: AbortSignal | null): void {
    signal?.throwIfAborted();
    if (epoch !== undefined && epoch !== this.identityEpoch)
      throw new ApiClientError('Session expired', 401, 'AUTH_SESSION_EXPIRED');
  }
  private refreshPromise: Promise<AuthSession | null> | null = null;

  async bootstrap(): Promise<AuthUser | null> {
    try {
      const session = await this.refreshAccess();
      return session.user;
    } catch {
      return null;
    }
  }

  async getProviders(): Promise<ProviderCapabilities> {
    return this.request<ProviderCapabilities>('/auth/providers');
  }

  getOAuthStartUrl(provider: 'google' | 'facebook' | 'zalo' | 'apple'): string {
    const base = resolveApiBaseUrl(import.meta.env.VITE_API_BASE_URL);
    const url = new URL(
      base + '/auth/oauth/' + encodeURIComponent(provider) + '/start',
      base.startsWith('/') ? window.location.origin : undefined,
    );
    return base.startsWith('/') ? url.pathname + url.search : url.toString();
  }

  async register(input: {
    email: string;
    displayName: string;
    password: string;
  }): Promise<RegistrationResult> {
    return this.request<RegistrationResult>('/auth/register', jsonRequest('POST', input));
  }

  async login(input: { email: string; password: string }): Promise<AuthSession> {
    const epoch = this.retireIdentity();
    const session = await this.request<AuthSession>('/auth/login', jsonRequest('POST', input), epoch);
    this.assertCurrent(epoch);
    this.accessToken = session.accessToken;
    this.userId = session.user.id;
    return session;
  }

  async verifyEmail(token: string): Promise<SimpleAuthResult> {
    return this.request<SimpleAuthResult>('/auth/verify-email', jsonRequest('POST', { token }));
  }

  async resendVerification(email: string): Promise<SimpleAuthResult> {
    return this.request<SimpleAuthResult>('/auth/resend-verification', jsonRequest('POST', { email }));
  }

  async forgotPassword(email: string): Promise<SimpleAuthResult> {
    return this.request<SimpleAuthResult>('/auth/forgot-password', jsonRequest('POST', { email }));
  }

  async resetPassword(token: string, password: string): Promise<SimpleAuthResult> {
    return this.request<SimpleAuthResult>('/auth/reset-password', jsonRequest('POST', { token, password }));
  }

  async getMe(): Promise<AuthUser> {
    return this.requestWithAuth<AuthUser>('/auth/me');
  }

  async getLanguages(search?: string): Promise<LanguageCatalogItem[]> {
    const params = new URLSearchParams({ limit: '50' });
    if (search?.trim()) params.set('search', search.trim());
    return this.request<LanguageCatalogItem[]>('/languages?' + params.toString());
  }

  async getProfile(): Promise<OwnProfile> {
    return this.requestWithAuth<OwnProfile>('/profile');
  }

  async getLearningProgress(): Promise<LearningProgress> {
    return this.requestWithAuth<LearningProgress>('/learning/progress');
  }

  async getContributorProgress(): Promise<CommunityReputationProgress> {
    return this.requestWithAuth<CommunityReputationProgress>('/reputation/progress');
  }

  async updateProfile(input: ProfileUpdateInput): Promise<OwnProfile> {
    return this.requestWithAuth<OwnProfile>('/profile', jsonRequest('PATCH', input));
  }

  async getPublicProfile(userId: string): Promise<PublicProfile> {
    return this.request<PublicProfile>('/profiles/' + encodeURIComponent(userId));
  }

  requestPublic<T>(path: string, init: RequestInit = {}): Promise<T> {
    return this.request<T>(path, init);
  }

  requestProtected<T>(path: string, init: RequestInit = {}): Promise<T> {
    return this.requestWithAuth<T>(path, init);
  }

  async logout(): Promise<void> {
    const headers = new Headers();
    if (this.accessToken) headers.set('Authorization', 'Bearer ' + this.accessToken);
    const epoch = this.retireIdentity();
    try {
      await this.request<SimpleAuthResult>('/auth/logout', { method: 'POST', headers }, epoch);
    } catch (error) {
      if (this.identityEpoch === epoch) throw error;
    }
  }

  async refreshAccess(): Promise<AuthSession> {
    if (this.refreshPromise) {
      const epoch = this.identityEpoch;
      const existing = await this.refreshPromise;
      this.assertCurrent(epoch);
      if (!existing) throw new ApiClientError('Session expired', 401, 'AUTH_SESSION_EXPIRED');
      return existing;
    }
    const epoch = this.identityEpoch;
    const refresh = this.request<RefreshResponse>('/auth/refresh', { method: 'POST' }, epoch)
      .then(async (session) => {
        // Hydrate using the candidate token without publishing it to other callers.
        const user = session.user ?? await this.request<AuthUser>('/auth/me', {
          headers: { Authorization: 'Bearer ' + session.accessToken },
        }, epoch);
        this.assertCurrent(epoch);
        if (this.userId !== null && this.userId !== user.id) {
          this.retireIdentity();
          throw new ApiClientError('Session expired', 401, 'AUTH_SESSION_EXPIRED');
        }
        this.accessToken = session.accessToken;
        this.userId = user.id;
        return { ...session, user };
      })
      .catch(() => {
        if (this.identityEpoch === epoch) this.retireIdentity();
        return null;
      })
      .finally(() => {
        if (this.refreshPromise === refresh) this.refreshPromise = null;
      });
    this.refreshPromise = refresh;
    const session = await refresh;
    if (!session) throw new ApiClientError('Session expired', 401, 'AUTH_SESSION_EXPIRED');
    return session;
  }

  getAccessToken(): string | null {
    return this.accessToken;
  }

  getAccessTokenForTests(): string | null {
    return this.getAccessToken();
  }

  private async requestWithAuth<T>(
    path: string,
    init: RequestInit = {},
    retry = true,
    epoch = this.identityEpoch,
  ): Promise<T> {
    this.assertCurrent(epoch, init.signal);
    const headers = new Headers(init.headers);
    if (this.accessToken) headers.set('Authorization', 'Bearer ' + this.accessToken);
    try {
      return await this.request<T>(path, { ...init, headers }, epoch);
    } catch (error) {
      this.assertCurrent(epoch, init.signal);
      if (!(error instanceof ApiClientError) || error.status !== 401 || !retry || path === '/auth/refresh') {
        throw error;
      }
      await this.refreshAccess();
      this.assertCurrent(epoch, init.signal);
      return this.requestWithAuth<T>(path, init, false, epoch);
    }
  }

  private async request<T>(path: string, init: RequestInit = {}, epoch?: number): Promise<T> {
    this.assertCurrent(epoch, init.signal);
    const headers = new Headers(init.headers);
    headers.set('Accept', 'application/json');
    const method = (init.method ?? 'GET').toUpperCase();
    if (init.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
    if (method !== 'GET' && method !== 'HEAD') {
      const base = resolveApiBaseUrl(import.meta.env.VITE_API_BASE_URL);
      const sameOriginCookie = sameOriginCsrfToken(base);
      const needsSessionCsrf = path === '/auth/refresh' || path === '/auth/logout' ||
        path === '/auth/logout-all' || headers.has('Authorization');
      const csrf = sameOriginCookie === undefined && needsSessionCsrf
        ? (await apiClient.request<{ csrfToken: string | null }>('/auth/csrf', {
          credentials: 'include', cache: 'no-store',
        })).csrfToken
        : sameOriginCookie === undefined ? null : sameOriginCookie;
      headers.delete('X-CSRF-Token');
      if (csrf) headers.set('X-CSRF-Token', csrf);
    }
    this.assertCurrent(epoch, init.signal);
    const result = await apiClient.request<T>(path, {
      ...init,
      headers,
      credentials: 'include',
    });
    this.assertCurrent(epoch, init.signal);
    return result;
  }
}

function jsonRequest(method: string, input: JsonValue): RequestInit {
  return {
    method,
    body: JSON.stringify(input),
  };
}

/** Undefined means another API origin: callers must use that API's token,
 * never an apex cookie. Same-origin requests re-read the double-submit cookie. */
export function sameOriginCsrfToken(baseUrl: string): string | null | undefined {
  if (new URL(baseUrl, window.location.origin).origin !== window.location.origin) return undefined;
  return readCookie('cdn_csrf');
}

function readCookie(name: string): string | null {
  if (typeof document === 'undefined') return null;
  const item = document.cookie.split(';').find((part) => part.trim().startsWith(name + '='));
  if (!item) return null;
  try {
    return decodeURIComponent(item.trim().slice(name.length + 1));
  } catch {
    return null;
  }
}

export const authApi = new AuthApi();
