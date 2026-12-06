import { audit } from '@/lib/audit';
import { platform, textArray } from '@/lib/db';
import { ApiError } from '@/lib/errors';
import { log, mask } from '@/lib/log';
import { normalize } from '@/lib/otp';
import { COMPANY_ROLES } from '@/lib/roles';
import { requirePerm, route } from '@/lib/router';
import { revokeAll } from '@/lib/session';
import { getUser, listView, type UserRow } from '@/lib/users';
import { EMAIL_RE, lower, trim, uuid } from '@/lib/util';
import { createLink } from './auth';

/** The company's own team (SR Software Technologies). Super admins only. */
const all = () => platform((t) => t.q<UserRow>('select * from tuitionhub.app_users where institution_id is null order by created_at'));
async function member(id: string) { const u = await getUser(id); if (u.institution_id) throw ApiError.notFound('Team member'); return u; }
async function ensureAnotherSuperAdmin(except: string) {
  if (!(await all()).some((x) => x.id !== except && x.status === 'ACTIVE' && x.roles.includes('SUPER_ADMIN'))) throw ApiError.bad('There must be at least one active super admin');
}

route('GET', '/platform/team', async (c) => { requirePerm(c, 'PLATFORM_TEAM'); return (await all()).map(listView); });

route('POST', '/platform/team', async (c) => {
  const me = requirePerm(c, 'PLATFORM_TEAM'), b = c.body;
  const name = trim(b.name, 80), email = lower(b.email);
  const e = ApiError.bad('Please fix the highlighted fields');
  if (!name || name.length < 2) e.field('name', 'Required');
  if (!EMAIL_RE.test(email)) e.field('email', 'Valid email required');
  if (!COMPANY_ROLES.includes(b.role)) e.field('role', 'Choose a role');
  if (Object.keys(e.errors).length) throw e;
  const phone = normalize(b.phone);
  if (await platform((t) => t.one('select 1 from tuitionhub.app_users where institution_id is null and lower(email) = $1', [email])))
    throw ApiError.bad('A team member with this email already exists', 'email', 'Already added');
  const id = uuid();
  await platform((t) => t.query("insert into tuitionhub.app_users (id, institution_id, name, email, phone, roles, status) values ($1, null, $2, $3, $4, $5::text[], 'INVITED')",
    [id, name, email, phone, textArray([b.role])]));
  const link = await createLink(id, 'INVITE', me.userId);
  log.info(`TEAM: ${mask.id(me.userId)} added member ${mask.id(id)} (${mask.email(email)}) as ${b.role}`);
  await audit(null, me.userId, me.name, 'CREATE', 'TeamMember', id, `Added ${name} (${email}) as ${b.role}`, c.ip);
  return { member: listView(await getUser(id)), inviteLink: link, message: `Share this link with ${name}. It works for 7 days; they will set a password and verify their mobile by SMS.` };
});

route('PUT', '/platform/team/:id', async (c) => {
  const me = requirePerm(c, 'PLATFORM_TEAM'), id = c.params.id, b = c.body;
  const u = await member(id);
  const role = b.role ?? u.roles[0];
  if (!COMPANY_ROLES.includes(role)) throw ApiError.bad('Choose a role', 'role', 'Invalid role');
  const asked = b.status ?? u.status;
  const status = u.status === 'INVITED' && asked === 'ACTIVE' ? 'INVITED' : asked;
  if (!['ACTIVE', 'DISABLED', 'INVITED'].includes(status) || (status === 'INVITED' && u.status !== 'INVITED')) throw ApiError.bad('Invalid status');
  const roleChanged = u.roles.join() !== role, statusChanged = status !== u.status;
  if (id === me.userId && (roleChanged || statusChanged)) throw ApiError.bad('You cannot change your own role or status. Ask another super admin.');
  if (u.roles.includes('SUPER_ADMIN') && (role !== 'SUPER_ADMIN' || status === 'DISABLED')) await ensureAnotherSuperAdmin(id);
  const name = b.name?.trim() ? trim(b.name, 80) : u.name;
  const phone = b.phone?.trim() ? normalize(b.phone) : u.phone;
  await platform((t) => t.query('update tuitionhub.app_users set name = $1, phone = $2, phone_verified = (phone_verified and phone = $2), roles = $3::text[], status = $4, updated_at = now() where id = $5',
    [name, phone, textArray([role]), status, id]));
  if (roleChanged || statusChanged || phone !== u.phone) await revokeAll(id);
  log.info(`TEAM: ${mask.id(me.userId)} updated member ${mask.id(id)}: role ${u.roles} -> ${role}, status ${u.status} -> ${status}`);
  await audit(null, me.userId, me.name, 'UPDATE', 'TeamMember', id, `${u.name}: role ${role}, status ${status}`, c.ip);
  return listView(await getUser(id));
});

route('DELETE', '/platform/team/:id', async (c) => {
  const me = requirePerm(c, 'PLATFORM_TEAM'), id = c.params.id;
  const u = await member(id);
  if (id === me.userId) throw ApiError.bad('You cannot remove yourself');
  if (u.roles.includes('SUPER_ADMIN')) await ensureAnotherSuperAdmin(id);
  await revokeAll(id);
  await platform((t) => t.query('delete from tuitionhub.app_users where id = $1 and institution_id is null', [id]));
  log.info(`TEAM: ${mask.id(me.userId)} removed member ${mask.id(id)} (${mask.email(u.email)})`);
  await audit(null, me.userId, me.name, 'DELETE', 'TeamMember', id, `Removed ${u.name} (${u.email})`, c.ip);
  return {};
});

route('POST', '/platform/team/:id/link', async (c) => {
  const me = requirePerm(c, 'PLATFORM_TEAM'), id = c.params.id;
  const u = await member(id);
  const kind = u.status === 'INVITED' ? 'INVITE' : 'RESET';
  const link = await createLink(id, kind, me.userId);
  await audit(null, me.userId, me.name, 'UPDATE', 'TeamMember', id, `${kind === 'INVITE' ? 'New invite link' : 'Password reset link'} for ${u.email}`, c.ip);
  return { link, message: `${kind === 'INVITE' ? 'Invite' : 'Reset'} link created for ${u.email}` };
});
