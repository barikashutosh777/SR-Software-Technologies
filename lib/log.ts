import { AsyncLocalStorage } from 'node:async_hooks';

/**
 * Logs for Vercel (Project -> Logs). Each line: LEVEL [requestId|userId] message.
 * Passwords, SMS codes, tokens and keys are never logged; emails and phones are masked (see mask helpers).
 */
/** Per-request data: request id, short user id for logs, full user id/name for database history. */
export type RequestInfo = { rid: string; uid?: string; fullUid?: string; userName?: string };
export const requestStore = new AsyncLocalStorage<RequestInfo>();

function line(level: string, msg: string) {
  const s = requestStore.getStore();
  return `${level.padEnd(5)} [${s?.rid ?? '-'}|${s?.uid ?? '-'}] ${msg}`;
}
const debugOn = () => (process.env.LOG_LEVEL ?? '').toLowerCase() === 'debug';

export const log = {
  debug: (m: string) => { if (debugOn()) console.log(line('DEBUG', m)); },
  info: (m: string) => console.log(line('INFO', m)),
  warn: (m: string) => console.warn(line('WARN', m)),
  error: (m: string, e?: unknown) => console.error(line('ERROR', m), e instanceof Error ? e.stack : e ?? ''),
};

export const mask = {
  email(e?: string | null) {
    if (!e) return '-';
    const at = e.indexOf('@');
    return at <= 0 ? '***' : `${e[0]}***${e.slice(at)}`;
  },
  phone(p?: string | null) {
    if (!p || p.length < 8) return '-';
    const cc = p.startsWith('+91') ? '+91 ' : p.slice(0, p.length - 10) + ' ';
    const l = p.slice(-10);
    return `${cc}${l.slice(0, 2)}•••••${l.slice(7)}`;
  },
  id(v?: unknown) { if (v == null) return '-'; const s = String(v); return s.length > 8 ? s.slice(0, 8) : s; },
  sid(v?: string) { if (!v) return '(not set)'; return v.length <= 8 ? '****' : `${v.slice(0, 4)}…${v.slice(-4)}`; },
};
