import { platform } from '@/lib/db';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
/** GET /api/health -> {"status":"UP"} when the database answers. */
export async function GET() {
  try {
    await platform((t) => t.query('select 1'));
    return Response.json({ status: 'UP' }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    console.error('ERROR [-|-] Health check failed:', (e as Error).message);
    return Response.json({ status: 'DOWN' }, { status: 503 });
  }
}
