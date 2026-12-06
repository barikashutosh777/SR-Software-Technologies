import { Pool, type PoolClient } from 'pg';
import { config } from './config';
import { requestStore } from './log';

/**
 * Database access with row-level security. Every unit of work is one transaction in which the API sets:
 *   app.platform = 'on'           company / system work (sign-in lookup, sign-up, owner console)
 *   app.institution_id = <uuid>   one institution's own data
 * set_config(..., true) lasts only for the transaction, so it is safe with Supabase's pooler (port 6543 on Vercel).
 * The login used (tuitionhub_app) cannot bypass these rules.
 */
const g = globalThis as unknown as { __thPool?: Pool };

function pool(): Pool {
  if (!g.__thPool) {
    const url = config().dbUrl;
    const local = /localhost|127\.0\.0\.1|host=\/tmp/.test(url);
    g.__thPool = new Pool({
      connectionString: url,
      max: config().db.max,
      idleTimeoutMillis: 10_000,
      connectionTimeoutMillis: 10_000,
      ssl: local ? undefined : { rejectUnauthorized: false },
      application_name: 'tuitionhub-next',
    });
    g.__thPool.on('error', (e) => console.error('DB pool error', e.message));
  }
  return g.__thPool;
}

export type Tx = PoolClient & { q: <T = Record<string, unknown>>(sql: string, params?: unknown[]) => Promise<T[]>; one: <T = Record<string, unknown>>(sql: string, params?: unknown[]) => Promise<T | null> };
type Ctx = { platform: boolean; institutionId?: string };

async function run<T>(ctx: Ctx, work: (tx: Tx) => Promise<T>): Promise<T> {
  const client = (await pool().connect()) as Tx;
  client.q = async (sql, params) => (await client.query(sql, params as unknown[])).rows as never;
  client.one = async (sql, params) => ((await client.query(sql, params as unknown[])).rows[0] ?? null) as never;
  const s = requestStore.getStore();
  try {
    await client.query('begin');
    await client.query(
      "select set_config('app.platform', $1, true), set_config('app.institution_id', $2, true), set_config('app.user_id', $3, true), set_config('app.user_name', $4, true)",
      [ctx.platform ? 'on' : '', ctx.institutionId ?? '', s?.fullUid ?? '', s?.userName ?? 'System'],
    );
    const out = await work(client);
    await client.query('commit');
    return out;
  } catch (e) {
    await client.query('rollback').catch(() => undefined);
    throw e;
  } finally {
    client.release();
  }
}

/** Company / system context. */
export const platform = <T>(work: (tx: Tx) => Promise<T>) => run({ platform: true }, work);
/** One institution's context: the database only shows and accepts that institution's rows. */
export const tenant = <T>(institutionId: string, work: (tx: Tx) => Promise<T>) => {
  if (!institutionId) throw new Error('institutionId is required');
  return run({ platform: false, institutionId }, work);
};

/** Text-array literal for whitelisted codes (roles, modules). */
export function textArray(items: string[]): string {
  for (const s of items) if (!/^[A-Z0-9_]{1,40}$/.test(s)) throw new Error('Invalid code ' + s);
  return '{' + items.join(',') + '}';
}
