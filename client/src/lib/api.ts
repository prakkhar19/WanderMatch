import { CSRF_HEADER, type ApiFailure, type PageMeta, type Paginated } from '@wandermatch/shared';

/** Origin of the API. Empty in development (Vite proxy keeps everything same-origin). */
export const API_ORIGIN = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '');
const BASE = `${API_ORIGIN}/api`;

/** Turns a stored path such as /uploads/avatars/x.png into a loadable URL. */
export const assetUrl = (path: string | null | undefined): string | undefined =>
  !path ? undefined : path.startsWith('http') ? path : `${API_ORIGIN}${path}`;

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly errors: { path: string; message: string }[] = [],
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export interface ApiResult<T> {
  data: T;
  message: string;
  meta?: PageMeta;
}

type Params = Record<string, string | number | boolean | string[] | undefined | null>;

/** The CSRF token lives in memory only (never in storage) and is fetched on demand. */
let csrfToken: string | null = null;
let csrfPending: Promise<string> | null = null;
let refreshPending: Promise<boolean> | null = null;
const listeners = new Set<() => void>();

/** Subscribe to "the session is gone" (refresh failed). Returns an unsubscribe function. */
export function onSessionExpired(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

async function fetchCsrf(): Promise<string> {
  csrfPending ??= fetch(`${BASE}/auth/csrf`, { credentials: 'include' })
    .then(async (res) => {
      const json = (await res.json()) as { data: { csrfToken: string } };
      csrfToken = json.data.csrfToken;
      return csrfToken;
    })
    .finally(() => {
      csrfPending = null;
    });
  return csrfPending;
}

/** Single-flight refresh: many requests failing at once trigger exactly one rotation. */
export function refreshSession(): Promise<boolean> {
  refreshPending ??= (async () => {
    try {
      const token = csrfToken ?? (await fetchCsrf());
      const res = await fetch(`${BASE}/auth/refresh`, {
        method: 'POST',
        credentials: 'include',
        headers: { [CSRF_HEADER]: token },
      });
      return res.ok;
    } catch {
      return false;
    } finally {
      setTimeout(() => {
        refreshPending = null;
      }, 0);
    }
  })();
  return refreshPending;
}

function buildUrl(path: string, params?: Params): string {
  const qs = new URLSearchParams();
  for (const [key, value] of Object.entries(params ?? {})) {
    if (value === undefined || value === null || value === '') continue;
    if (Array.isArray(value)) {
      if (value.length) qs.set(key, value.join(','));
    } else qs.set(key, String(value));
  }
  const query = qs.toString();
  return `${BASE}${path}${query ? `?${query}` : ''}`;
}

const NO_REFRESH = ['/auth/login', '/auth/register', '/auth/refresh', '/auth/logout', '/auth/csrf'];

async function request<T>(
  method: string,
  path: string,
  opts: { params?: Params; body?: unknown; form?: FormData } = {},
  attempt = 0,
): Promise<ApiResult<T>> {
  const headers: Record<string, string> = {};
  if (method !== 'GET') headers[CSRF_HEADER] = csrfToken ?? (await fetchCsrf());
  if (opts.body !== undefined) headers['Content-Type'] = 'application/json';

  let res: Response;
  try {
    res = await fetch(buildUrl(path, opts.params), {
      method,
      credentials: 'include',
      headers,
      body: opts.form ?? (opts.body !== undefined ? JSON.stringify(opts.body) : undefined),
    });
  } catch {
    throw new ApiError(0, 'NETWORK_ERROR', 'We could not reach WanderMatch. Check your connection and try again.');
  }

  let json: unknown = null;
  try {
    json = await res.json();
  } catch {
    /* non-JSON body */
  }

  if (res.ok) {
    const okBody = json as ApiResult<T> | null;
    return {
      data: (okBody?.data ?? null) as T,
      message: okBody?.message ?? '',
      ...(okBody?.meta ? { meta: okBody.meta } : {}),
    };
  }

  const failure = (json ?? {}) as Partial<ApiFailure>;
  if (res.status === 403 && failure.code === 'CSRF_INVALID' && attempt === 0) {
    csrfToken = null;
    return request<T>(method, path, opts, 1);
  }
  if (res.status === 401 && failure.code === 'UNAUTHENTICATED' && attempt === 0 && !NO_REFRESH.includes(path)) {
    if (await refreshSession()) return request<T>(method, path, opts, 1);
    listeners.forEach((fn) => fn());
  }
  throw new ApiError(
    res.status,
    failure.code ?? 'UNKNOWN_ERROR',
    failure.message ?? 'Something went wrong. Please try again.',
    failure.errors ?? [],
  );
}

export const api = {
  /** GET returning just the data. */
  get: async <T>(path: string, params?: Params): Promise<T> => (await request<T>('GET', path, { params })).data,
  /** GET for paginated lists. */
  getPage: async <T>(path: string, params?: Params): Promise<Paginated<T>> => {
    const res = await request<T[]>('GET', path, { params });
    return { items: res.data, meta: res.meta ?? { page: 1, limit: res.data.length, total: res.data.length, pages: 1 } };
  },
  /** Writes return { data, message } so callers can show the server's confirmation text. */
  post: <T = unknown>(path: string, body?: unknown) => request<T>('POST', path, { body: body ?? {} }),
  put: <T = unknown>(path: string, body?: unknown) => request<T>('PUT', path, { body: body ?? {} }),
  patch: <T = unknown>(path: string, body?: unknown) => request<T>('PATCH', path, { body: body ?? {} }),
  delete: <T = unknown>(path: string) => request<T>('DELETE', path),
  upload: <T = unknown>(path: string, form: FormData) => request<T>('POST', path, { form }),
};

export const errorMessage = (err: unknown): string =>
  err instanceof ApiError
    ? err.message
    : err instanceof Error
      ? err.message
      : 'Something went wrong. Please try again.';
