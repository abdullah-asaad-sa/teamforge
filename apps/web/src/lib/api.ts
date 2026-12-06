import { useAppStore } from '../store/app.store';

const API_BASE = '/api/v1';

export class ApiError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
  }
}

let inFlightRefresh: Promise<string | null> | undefined;

async function rotateTokens(): Promise<string | null> {
  const { refreshToken, setAuth, clearAuth } = useAppStore.getState();
  if (!refreshToken) return null;
  const res = await fetch(`${API_BASE}/auth/refresh`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    signal: AbortSignal.timeout(15000),
    body: JSON.stringify({ refreshToken }),
  });
  if (useAppStore.getState().refreshToken !== refreshToken) return null;
  if (!res.ok) {
    if (res.status === 401) {
      clearAuth();
      return null;
    }
    throw new ApiError(res.status, 'REFRESH_FAILED', 'Could not refresh your session. Please try again.');
  }
  const data = await res.json();
  setAuth({ user: data.user, accessToken: data.accessToken, refreshToken: data.refreshToken });
  return data.accessToken;
}

export function refreshTokens(): Promise<string | null> {
  if (!inFlightRefresh) {
    inFlightRefresh = rotateTokens().finally(() => { inFlightRefresh = undefined; });
  }
  return inFlightRefresh;
}

const PUBLIC_AUTH_PATHS = new Set([
  '/auth/login', '/auth/register', '/auth/refresh', '/auth/verify-email',
  '/auth/resend-verification', '/auth/forgot-password', '/auth/reset-password',
]);

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
  retryOn401 = true,
): Promise<T> {
  const { accessToken, user } = useAppStore.getState();
  const headers = new Headers(options.headers || {});
  if (options.body && !(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (accessToken) {
    headers.set('Authorization', `Bearer ${accessToken}`);
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    signal: options.signal ? AbortSignal.any([options.signal, AbortSignal.timeout(30000)]) : AbortSignal.timeout(30000),
    headers,
    credentials: 'include',
  });

  if (res.status === 401 && retryOn401 && accessToken && !PUBLIC_AUTH_PATHS.has(path)) {
    const session = useAppStore.getState();
    if (session.user?.id !== user?.id) throw new ApiError(401, 'SESSION_CHANGED', 'Your session changed');
    const current = session.accessToken;
    const newAccess = current === accessToken ? await refreshTokens() : current;
    if (newAccess) {
      return apiRequest<T>(path, options, false);
    }
  }

  if (!res.ok) {
    let errBody: any = {};
    try {
      errBody = await res.json();
    } catch {
      // non-json error
    }
    throw new ApiError(
      res.status,
      errBody.code || `HTTP_${res.status}`,
      errBody.message || res.statusText || 'Request failed',
      errBody.details,
    );
  }

  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    return res.json() as Promise<T>;
  }
  return (await res.text()) as unknown as T;
}

export const api = {
  get: <T>(path: string, signal?: AbortSignal) => apiRequest<T>(path, { method: 'GET', signal }),
  post: <T>(path: string, body?: unknown) =>
    apiRequest<T>(path, { method: 'POST', body: body instanceof FormData ? body : JSON.stringify(body ?? {}) }),
  patch: <T>(path: string, body?: unknown) =>
    apiRequest<T>(path, { method: 'PATCH', body: JSON.stringify(body ?? {}) }),
  delete: <T>(path: string) => apiRequest<T>(path, { method: 'DELETE' }),
};
