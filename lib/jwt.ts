import { SignJWT, jwtVerify } from 'jose';
import { config } from './config';
import { uuid } from './util';

/** Same token format as the Java API (HS256, claims iid/name/roles/perms/tv), so tokens are interchangeable. */
export type AuthUser = { userId: string; institutionId: string | null; name: string; roles: string[]; permissions: string[] };
const key = () => new TextEncoder().encode(config().jwt.secret);

export async function issue(u: AuthUser, tokenVersion: number) {
  const now = Math.floor(Date.now() / 1000);
  return new SignJWT({ iid: u.institutionId, name: u.name, roles: u.roles, perms: u.permissions, tv: tokenVersion })
    .setProtectedHeader({ alg: 'HS256' }).setIssuer(config().jwt.issuer).setSubject(u.userId)
    .setIssuedAt(now).setExpirationTime(now + config().jwt.accessTtlSec).setJti(uuid()).sign(key());
}

export async function parse(token: string): Promise<{ user: AuthUser; tv: number } | null> {
  try {
    const { payload: c } = await jwtVerify(token, key(), { issuer: config().jwt.issuer, algorithms: ['HS256'] });
    return {
      user: { userId: String(c.sub), institutionId: (c.iid as string) ?? null, name: String(c.name ?? ''), roles: (c.roles as string[]) ?? [], permissions: (c.perms as string[]) ?? [] },
      tv: Number(c.tv ?? 0),
    };
  } catch { return null; }
}
