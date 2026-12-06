import { audit } from '@/lib/audit';
import { tenant, textArray } from '@/lib/db';
import { ApiError } from '@/lib/errors';
import { normalize } from '@/lib/otp';
import { INSTITUTION_ROLES } from '@/lib/roles';
import { requireInstitution, requirePerm, route, type Ctx } from '@/lib/router';
import { revokeAll } from '@/lib/session';
import { getUser, listView, type UserRow } from '@/lib/users';
import { EMAIL_RE, lower, trim, uuid } from '@/lib/util';
import { createLink } from './auth';

/** Institution logins (admins, teachers, accountants, wardens). Scoped to the caller's institution by RLS. */
function admin(c: Ctx) {
  const u = requireInstitution(c);
  if (!u.permissions.includes('USER_MANAGE')) throw ApiError.forbidden('You do not have permission to manage users');
  return u;
}
const all = (iid: string) => tenant(iid, (t) => t.q<UserRow>('select * from tuitionhub.app_users where institution_id = $1 order by created_at', [iid]));
async function mine(iid: string, id: string) { const u = (await all(iid)).find((x) => x.id === id); if (!u) throw ApiError.notFound('User'); return u; }
function roles(input: unknown): string[] {
  if (!Array.isArray(input) || !input.length) throw ApiError.bad('Choose at least one role', 'roles', 'Required');
  for (const r of input) if (!INSTITUTION_ROLES.includes(r)) throw ApiError.bad('Invalid role ' + r, 'roles', 'Invalid');
  return [...new Set(input as string[])];
}
async function lastAdmin(iid: string, except: string) {
  if (!(await all(iid)).some((x) => x.id !== except && x.status === 'ACTIVE' && x.roles.includes('INSTITUTION_ADMIN'))) throw ApiError.bad('There must be at least one active admin');
}

route('GET', '/users', async (c) => (await all(admin(c).institutionId)).map(listView));

route('POST', '/users', async (c) => {
  const me = admin(c), b = c.body;
  const name = trim(b.name, 80), email = lower(b.email);
  if (!name || name.length < 2) throw ApiError.bad('Name is required', 'name', 'Required');
  if (!EMAIL_RE.test(email)) throw ApiError.bad('Valid email required', 'email', 'Invalid');
  const phone = normalize(b.phone), r = roles(b.roles);
  if ((await all(me.institutionId)).some((x) => x.email.toLowerCase() === email)) throw ApiError.bad('This email already has a login', 'email', 'Already added');
  const id = uuid();
  await tenant(me.institutionId, (t) => t.query("insert into tuitionhub.app_users (id, institution_id, name, email, phone, roles, status) values ($1,$2,$3,$4,$5,$6::text[],'INVITED')",
    [id, me.institutionId, name, email, phone, textArray(r)]));
  const link = await createLink(id, 'INVITE', me.userId);
  await audit(me.institutionId, me.userId, me.name, 'CREATE', 'User', id, `Invited ${name} (${r.join(', ')})`, c.ip);
  return { ...listView(await getUser(id)), inviteLink: link };
});

route('PUT', '/users/:id', async (c) => {
  const me = admin(c), id = c.params.id;
  const u = await mine(me.institutionId, id);
  const r = roles(c.body.roles);
  const asked = c.body.status ?? u.status;
  const status = u.status === 'INVITED' && asked === 'ACTIVE' ? 'INVITED' : asked;
  if (!['ACTIVE', 'DISABLED', 'INVITED'].includes(status) || (status === 'INVITED' && u.status !== 'INVITED')) throw ApiError.bad('Invalid status');
  if (id === me.userId && (!u.roles.every((x) => r.includes(x)) || status !== u.status)) throw ApiError.bad('You cannot reduce your own access. Ask another admin.');
  if (u.roles.includes('INSTITUTION_ADMIN') && (!r.includes('INSTITUTION_ADMIN') || status === 'DISABLED')) await lastAdmin(me.institutionId, id);
  await tenant(me.institutionId, (t) => t.query('update tuitionhub.app_users set roles = $1::text[], status = $2, updated_at = now() where id = $3 and institution_id = $4', [textArray(r), status, id, me.institutionId]));
  if (r.join() !== u.roles.join() || status !== u.status) await revokeAll(id);
  await audit(me.institutionId, me.userId, me.name, 'UPDATE', 'User', id, `${u.name}: ${r.join(', ')}, ${status}`, c.ip);
  return listView(await getUser(id));
});

route('DELETE', '/users/:id', async (c) => {
  const me = admin(c), id = c.params.id;
  const u = await mine(me.institutionId, id);
  if (id === me.userId) throw ApiError.bad('You cannot remove yourself');
  if (u.roles.includes('INSTITUTION_ADMIN')) await lastAdmin(me.institutionId, id);
  await revokeAll(id);
  await tenant(me.institutionId, (t) => t.query('delete from tuitionhub.app_users where id = $1 and institution_id = $2', [id, me.institutionId]));
  await audit(me.institutionId, me.userId, me.name, 'DELETE', 'User', id, `Removed login of ${u.name}`, c.ip);
  return {};
});

route('POST', '/users/:id/link', async (c) => {
  const me = admin(c), id = c.params.id;
  const u = await mine(me.institutionId, id);
  const kind = u.status === 'INVITED' ? 'INVITE' : 'RESET';
  const link = await createLink(id, kind, me.userId);
  await audit(me.institutionId, me.userId, me.name, 'UPDATE', 'User', id, `${kind} link created for ${u.email}`, c.ip);
  return { link };
});

route('GET', '/audit-logs', async (c) => {
  const me = requirePerm(c, 'AUDIT_VIEW');
  if (!me.institutionId) throw ApiError.forbidden('Institution accounts only');
  const size = Math.max(1, Math.min(200, Number(c.query.get('size')) || 50)), page = Math.max(0, Number(c.query.get('page')) || 0);
  const entity = c.query.get('entity') || null, q = c.query.get('q') ? `%${String(c.query.get('q')).toLowerCase().replace(/%/g, '')}%` : null;
  const where = "institution_id = $1 and ($2::text is null or entity = $2) and ($3::text is null or lower(summary || ' ' || coalesce(user_name,'')) like $3)";
  return tenant(me.institutionId, async (t) => {
    const total = Number((await t.one<{ n: string }>(`select count(*) n from tuitionhub.audit_log where ${where}`, [me.institutionId, entity, q]))!.n);
    const rows = await t.q<{ id: string; at: Date; user_name: string; action: string; entity: string; entity_id: string; summary: string }>(
      `select * from tuitionhub.audit_log where ${where} order by at desc limit $4 offset $5`, [me.institutionId, entity, q, size, page * size]);
    return { content: rows.map((r) => ({ id: Number(r.id), at: r.at.toISOString(), userName: r.user_name, action: r.action, entity: r.entity, entityId: r.entity_id, summary: r.summary })),
      page, size, totalElements: total, totalPages: Math.ceil(total / size) };
  });
});
