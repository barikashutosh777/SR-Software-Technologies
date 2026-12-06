/**
 * Access token lives ONLY in memory (never localStorage/sessionStorage) so XSS cannot steal a
 * long-lived credential from storage. The refresh token is an HttpOnly, Secure, SameSite cookie set
 * by the API, which JavaScript cannot read. After a page reload the app calls /auth/refresh.
 */
let accessToken: string | null = null;
const listeners = new Set<(t: string | null) => void>();

export const tokenStore = {
  get: () => accessToken,
  set(token: string | null) {
    accessToken = token;
    listeners.forEach((l) => l(token));
  },
  clear() {
    this.set(null);
  },
  subscribe(fn: (t: string | null) => void) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
};
