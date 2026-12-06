import { ApiError } from './errors';
import { platform, type Tx } from './db';
import { log } from './log';

/** Sliding-window limits stored in the database (works across Vercel's many short-lived instances). */
const maskKey = (k: string) => k.replace(/(\+?\d{6})\d+(\d{3})/, '$1•••$2').replace(/([^:@])[^:@]*@/, '$1***@');

export async function count(key: string, windowSec: number, tx?: Tx): Promise<number> {
  const q = async (t: Tx) => Number((await t.one<{ c: string }>("select count(*) c from tuitionhub.rate_limit_hits where key = $1 and at > now() - make_interval(secs => $2)", [key, windowSec]))!.c);
  return tx ? q(tx) : platform(q);
}
export async function check(key: string, max: number, windowSec: number, message: string) {
  if ((await count(key, windowSec)) >= max) {
    log.warn(`RATE LIMIT hit: ${maskKey(key)} (max ${max} per ${windowSec}s)`);
    throw ApiError.tooMany(message);
  }
}
export async function hit(...keys: string[]) {
  if (!keys.length) return;
  await platform((t) => t.query('insert into tuitionhub.rate_limit_hits (key) select unnest($1::text[])', [keys]));
}
export async function take(key: string, max: number, windowSec: number, message: string) {
  await check(key, max, windowSec, message);
  await hit(key);
}
export async function reset(key: string) {
  await platform((t) => t.query('delete from tuitionhub.rate_limit_hits where key = $1', [key]));
}
