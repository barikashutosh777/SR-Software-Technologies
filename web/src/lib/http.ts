import axios, { AxiosError, type InternalAxiosRequestConfig } from 'axios';
import { env } from '@/config/env';
import { tokenStore } from './tokenStore';

declare module 'axios' {
  interface AxiosRequestConfig {
    /** Do not try to refresh the token when this request returns 401 (login/refresh endpoints). */
    skipAuthRefresh?: boolean;
    _retry?: boolean;
  }
}

export const http = axios.create({
  baseURL: env.apiBaseUrl,
  withCredentials: true, // send the HttpOnly refresh cookie
  timeout: 30_000,
  headers: { 'X-Requested-With': 'XMLHttpRequest', Accept: 'application/json' },
  xsrfCookieName: 'XSRF-TOKEN', // Spring Security CookieCsrfTokenRepository defaults
  xsrfHeaderName: 'X-XSRF-TOKEN',
});

http.interceptors.request.use((config: InternalAxiosRequestConfig) => {
  const token = tokenStore.get();
  if (token) config.headers.set('Authorization', `Bearer ${token}`);
  return config;
});

// Single-flight refresh: many parallel 401s trigger only one /auth/refresh call.
let refreshing: Promise<string | null> | null = null;
let onSessionExpired: () => void = () => {};
export const setSessionExpiredHandler = (fn: () => void) => { onSessionExpired = fn; };

export function refreshAccessToken(): Promise<string | null> {
  if (!refreshing) {
    refreshing = http
      .post<{ accessToken: string }>('/auth/refresh', null, { skipAuthRefresh: true })
      .then((r) => { tokenStore.set(r.data.accessToken); return r.data.accessToken; })
      .catch(() => { tokenStore.clear(); return null; })
      .finally(() => { refreshing = null; });
  }
  return refreshing;
}

http.interceptors.response.use(
  (r) => r,
  async (error: AxiosError) => {
    const original = error.config;
    if (error.response?.status === 401 && original && !original.skipAuthRefresh && !original._retry) {
      original._retry = true;
      const token = await refreshAccessToken();
      if (token) return http(original);
      onSessionExpired();
    }
    return Promise.reject(error);
  },
);

interface ProblemDetail { title?: string; detail?: string; message?: string; errors?: Record<string, string> | { field: string; message: string }[] }

/** Converts any API error (RFC 7807 ProblemDetail or otherwise) into a safe, user-readable message. */
export function apiErrorMessage(err: unknown, fallback = 'Something went wrong. Please try again.'): string {
  if (axios.isAxiosError(err)) {
    if (!err.response) return err.code === 'ECONNABORTED' ? 'The server took too long to respond.' : 'Cannot reach the server. Check your connection.';
    const data = err.response.data as ProblemDetail | undefined;
    if (err.response.status === 403) return data?.detail ?? 'You do not have permission to do this.';
    if (err.response.status === 429) return data?.detail ?? 'Too many attempts. Please wait a minute and try again.';
    if (err.response.status >= 500) return 'Server error. Please try again shortly.';
    return data?.detail ?? data?.message ?? data?.title ?? fallback;
  }
  return fallback;
}

/** Field errors from a 400 ProblemDetail, for mapping onto form fields. */
export function apiFieldErrors(err: unknown): Record<string, string> {
  if (!axios.isAxiosError(err)) return {};
  const errors = (err.response?.data as ProblemDetail | undefined)?.errors;
  if (!errors) return {};
  if (Array.isArray(errors)) return Object.fromEntries(errors.map((e) => [e.field, e.message]));
  return errors;
}
