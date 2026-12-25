import { API_BASE_URL } from '@/constants/api';
import type { ApiErrorResponse } from '@/types/api';

import { ApiError, AuthError, NetworkError } from './errors';

type TokenGetter = () =>
  | string
  | null
  | undefined
  | Promise<string | null | undefined>;

let tokenGetter: TokenGetter | null = null;

export function setTokenGetter(getter: TokenGetter | null): void {
  tokenGetter = getter;
}

type QueryParams = Record<string, string | number | boolean | undefined | null>;

/** Longer than the server's own 30-second limit on AI requests. */
const REQUEST_TIMEOUT_MS = 45_000;

interface ApiClientOptions extends Omit<RequestInit, 'body' | 'signal'> {
  signal?: AbortSignal;
  timeoutMs?: number;
  /** When true (default), throws AuthError if no token. When false, skips auth entirely. */
  authenticated?: boolean;
  /** When true, attaches token if available but doesn't throw if missing. */
  authOptional?: boolean;
  params?: QueryParams;
  body?: unknown;
}

function buildUrl(
  path: string,
  params?: Record<string, string | number | boolean | undefined | null>,
): string {
  const url = `${API_BASE_URL}${path}`;
  if (!params) return url;

  const searchParams = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value != null) {
      searchParams.append(key, String(value));
    }
  }

  const qs = searchParams.toString();
  return qs ? `${url}?${qs}` : url;
}

export async function apiClient<T>(
  path: string,
  options: ApiClientOptions = {},
): Promise<T> {
  const {
    authenticated = true,
    authOptional = false,
    params,
    body,
    headers,
    signal,
    timeoutMs = REQUEST_TIMEOUT_MS,
    ...fetchOptions
  } = options;

  const requestHeaders: Record<string, string> = {
    ...(headers as Record<string, string>),
  };

  if (body != null) {
    requestHeaders['Content-Type'] = 'application/json';
  }

  if (authOptional) {
    // Best-effort: attach token if available, proceed unauthenticated if not
    if (tokenGetter) {
      const token = await Promise.resolve(tokenGetter()).catch((err) => {
        if (__DEV__) console.warn('[api-client] authOptional token retrieval failed:', err);
        return null;
      });
      if (token) {
        requestHeaders['Authorization'] = `Bearer ${token}`;
      }
    }
  } else if (authenticated) {
    if (!tokenGetter) {
      throw new AuthError();
    }
    const token = await Promise.resolve(tokenGetter());
    if (!token) {
      throw new AuthError();
    }
    requestHeaders['Authorization'] = `Bearer ${token}`;
  }

  const url = buildUrl(path, params);

  if (__DEV__) console.log(`[api-client] ${fetchOptions.method ?? 'GET'} ${url}`);

  // The timer covers the body too, because reading it can also stall.
  const controller = new AbortController();
  const abort = () => controller.abort();
  const timer = setTimeout(abort, timeoutMs);
  if (signal?.aborted) abort();
  signal?.addEventListener('abort', abort);

  let response: Response;
  let text: string;
  try {
    response = await fetch(url, {
      ...fetchOptions,
      headers: requestHeaders,
      body: body != null ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
    text = await response.text();
  } catch (error) {
    // No connection, a dropped one or the timeout. The error type depends on
    // which fetch is installed, so it cannot be used to tell them apart.
    if (__DEV__) console.warn('[api-client] Request failed:', url, error);
    throw new NetworkError();
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', abort);
  }

  if (!response.ok) {
    let errorBody: ApiErrorResponse | null = null;
    try {
      const parsed: ApiErrorResponse | string | null = JSON.parse(text);
      errorBody = typeof parsed === 'string' ? { error: parsed } : parsed;
    } catch {
      // Use statusText if body isn't parseable
    }

    throw new ApiError(
      response.status,
      errorBody?.error || errorBody?.detail || errorBody?.title || response.statusText,
      {
        requestId: errorBody?.requestId,
        code: errorBody?.code,
        fieldErrors: errorBody?.errors,
      },
    );
  }

  return (text ? JSON.parse(text) : undefined) as T;
}
