import { config } from '@/lib/config';
import { platform } from '@/lib/db';
import { log } from '@/lib/log';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
/** Daily housekeeping (vercel.json cron): expired SMS challenges, captchas, rate-limit hits, old sessions and invites. */
export async function GET(req: Request) {
  const secret = config().cronSecret;
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) return new Response('Unauthorized', { status: 401 });
  const n = await platform(async (t) => ({
    otp: (await t.query("delete from tuitionhub.otp_challenges where expires_at < now() - interval '2 days'")).rowCount,
    captcha: (await t.query('delete from tuitionhub.captcha_challenges where expires_at < now()')).rowCount,
    limits: (await t.query("delete from tuitionhub.rate_limit_hits where at < now() - interval '2 days'")).rowCount,
    sessions: (await t.query("delete from tuitionhub.refresh_tokens where expires_at < now() - interval '2 days' or (revoked_at is not null and revoked_at < now() - interval '30 days')")).rowCount,
    invites: (await t.query("delete from tuitionhub.invites where expires_at < now() - interval '30 days' or revoked_at < now() - interval '30 days'")).rowCount,
  }));
  log.info(`CLEANUP: removed ${JSON.stringify(n)}`);
  return Response.json(n);
}
