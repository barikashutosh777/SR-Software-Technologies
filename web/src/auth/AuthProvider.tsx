import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { authApi } from '@/api/auth';
import { refreshAccessToken, setSessionExpiredHandler } from '@/lib/http';
import { tokenStore } from '@/lib/tokenStore';
import { queryClient } from '@/lib/queryClient';
import { isOtpRequired, type CaptchaAnswer, type Institution, type Module, type OtpRequired, type User } from '@/types';
import { useIdleTimeout } from './useIdleTimeout';
import { env } from '@/config/env';

interface AuthCtx {
  user: User | null;
  status: 'loading' | 'authenticated' | 'anonymous';
  /** Returns the user, or an SMS-code challenge for admins (finish with verifyLogin). */
  login: (slug: string, email: string, password: string, captcha?: CaptchaAnswer) => Promise<User | OtpRequired>;
  verifyLogin: (otpToken: string, code: string) => Promise<User>;
  setSession: (token: string, user: User) => void;
  logout: (reason?: 'manual' | 'idle' | 'expired') => Promise<void>;
  can: (perm: string) => boolean;
  canAny: (...perms: string[]) => boolean;
  hasModule: (m: Module) => boolean;
  readOnly: boolean;
  updateInstitution: (i: Institution) => void;
  logoutReason: string | null;
}

const Ctx = createContext<AuthCtx | null>(null);
const LAST_SLUG = 'th_last_slug'; // non-sensitive: only remembers which login page to show

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [status, setStatus] = useState<AuthCtx['status']>('loading');
  const [logoutReason, setLogoutReason] = useState<string | null>(null);

  const clear = useCallback(() => {
    tokenStore.clear();
    queryClient.clear(); // never leave one institution's cached data around for the next login
    setUser(null);
    setStatus('anonymous');
  }, []);

  const logout = useCallback(async (reason: 'manual' | 'idle' | 'expired' = 'manual') => {
    try { await authApi.logout(); } catch { /* ignore network errors on logout */ }
    clear();
    setLogoutReason(reason === 'idle' ? 'You were signed out after a period of inactivity.' : reason === 'expired' ? 'Your session expired. Please sign in again.' : null);
  }, [clear]);

  // Restore session on page load via the HttpOnly refresh cookie.
  useEffect(() => {
    let alive = true;
    setSessionExpiredHandler(() => { if (alive) { clear(); setLogoutReason('Your session expired. Please sign in again.'); } });
    (async () => {
      const token = await refreshAccessToken();
      if (!alive) return;
      if (!token) return setStatus('anonymous');
      try { const me = await authApi.me(); if (alive) { setUser(me); setStatus('authenticated'); } } catch { if (alive) clear(); }
    })();
    return () => { alive = false; };
  }, [clear]);

  // Log out every open tab when the user logs out in one of them.
  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return;
    const ch = new BroadcastChannel('th_auth');
    ch.onmessage = (e) => { if (e.data === 'logout') clear(); };
    const unsub = tokenStore.subscribe((t) => { if (!t) ch.postMessage('logout'); });
    return () => { unsub(); ch.close(); };
  }, [clear]);

  const setSession = useCallback((token: string, u: User) => {
    tokenStore.set(token);
    setUser(u); setStatus('authenticated'); setLogoutReason(null);
    if (u.institution) localStorage.setItem(LAST_SLUG, u.institution.slug);
  }, []);

  const login = useCallback(async (slug: string, email: string, password: string, captcha?: CaptchaAnswer) => {
    const r = await authApi.login(slug, email, password, captcha);
    if (isOtpRequired(r)) return r;
    setSession(r.accessToken, r.user);
    return r.user;
  }, [setSession]);

  const verifyLogin = useCallback(async (otpToken: string, code: string) => {
    const r = await authApi.loginVerify(otpToken, code);
    setSession(r.accessToken, r.user);
    return r.user;
  }, [setSession]);

  useIdleTimeout(status === 'authenticated', env.idleTimeoutMs, () => logout('idle'));

  const value = useMemo<AuthCtx>(() => {
    const perms = new Set(user?.permissions ?? []);
    return {
      user, status, login, verifyLogin, setSession, logout, logoutReason,
      can: (p) => perms.has(p),
      canAny: (...ps) => ps.some((p) => perms.has(p)),
      hasModule: (m) => !!user?.institution?.subscription.modules.includes(m),
      readOnly: user?.institution?.subscription.status === 'EXPIRED',
      updateInstitution: (i) => setUser((u) => (u ? { ...u, institution: i } : u)),
    };
  }, [user, status, login, verifyLogin, setSession, logout, logoutReason]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth() {
  const c = useContext(Ctx);
  if (!c) throw new Error('useAuth must be used inside AuthProvider');
  return c;
}

export const lastSlug = () => localStorage.getItem(LAST_SLUG);
