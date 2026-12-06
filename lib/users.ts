import { platform, type Tx } from './db';
import { ApiError } from './errors';
import * as inst from './institutions';
import { platformInfo } from './platformConfig';
import { permissions } from './roles';

export type UserRow = {
  id: string; institution_id: string | null; name: string; email: string; phone: string; phone_verified: boolean; roles: string[]; status: string;
  password_hash: string | null; failed_logins: number; locked_until: Date | null; token_version: number; last_login_at: Date | null; created_at: Date;
};
export const locked = (u: UserRow) => !!u.locked_until && u.locked_until.getTime() > Date.now();

export async function getUser(id: string, t?: Tx): Promise<UserRow> {
  const q = (x: Tx) => x.one<UserRow>('select * from tuitionhub.app_users where id = $1', [id]);
  const u = t ? await q(t) : await platform(q);
  if (!u) throw ApiError.notFound('User');
  return u;
}

export async function permsOf(u: UserRow): Promise<string[]> {
  if (!u.institution_id) return permissions(u.roles, null);
  const i = await platform((t) => inst.find(t, u.institution_id!));
  return permissions(u.roles, i.modules);
}

/** The user JSON the web app expects from /auth/me and sign-in. */
export async function userView(u: UserRow) {
  let institution = null as unknown, perms: string[];
  if (u.institution_id) {
    const i = await platform((t) => inst.find(t, u.institution_id!));
    perms = permissions(u.roles, i.modules);
    institution = await platform((t) => inst.view(t, i, false));
  } else perms = permissions(u.roles, null);
  return {
    id: u.id, name: u.name, email: u.email, phone: u.phone, roles: u.roles, permissions: perms, status: u.status, institution,
    lastLoginAt: u.last_login_at?.toISOString() ?? null, staffId: null, platform: await platformInfo(),
  };
}

export const listView = (u: UserRow) => ({
  id: u.id, name: u.name, email: u.email, phone: u.phone, roles: u.roles, permissions: [], status: u.status,
  lastLoginAt: u.last_login_at?.toISOString() ?? null, createdAt: u.created_at?.toISOString() ?? null,
});
