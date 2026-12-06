import { dispatch } from '@/lib/router';
// Register all endpoints (each file calls route(...)).
import '@/handlers/auth';
import '@/handlers/public';
import '@/handlers/team';
import '@/handlers/platform';
import '@/handlers/billing';
import '@/handlers/users';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 30;

type P = { params: Promise<{ path: string[] }> };
const handle = async (req: Request, { params }: P) => dispatch(req, (await params).path ?? []);
export { handle as GET, handle as POST, handle as PUT, handle as PATCH, handle as DELETE, handle as OPTIONS };
