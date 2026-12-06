import crypto from 'node:crypto';
import { config } from './config';
import { tenant, type Tx } from './db';
import { log, mask } from './log';
import { sha256 } from './util';

/**
 * Client data encryption - byte-for-byte the same format as the Java API (crypto/Aead.java, FieldCipher.java,
 * DataKeyService.java), so data written here can be read by the Spring Boot API later and vice versa.
 *   value:  e1.<keyVersion>.<base64(nonce12 | ciphertext | tag16)>   AES-256-GCM, aad = "<institutionId>|<field>"
 *   wrapped data key: base64(nonce | ct | tag) with the master key, aad = "data-key|<institutionId>|<version>"
 */
const b64 = (b: Buffer) => b.toString('base64').replace(/=+$/, '');
const unb64 = (s: string) => Buffer.from(s, 'base64');

export function seal(key: Buffer, plain: Buffer, aad?: Buffer): Buffer {
  const nonce = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', key, nonce);
  if (aad) c.setAAD(aad);
  const ct = Buffer.concat([c.update(plain), c.final()]);
  return Buffer.concat([nonce, ct, c.getAuthTag()]);
}
export function open(key: Buffer, sealed: Buffer, aad?: Buffer): Buffer {
  if (sealed.length < 28) throw new Error('Encrypted value is damaged');
  const d = crypto.createDecipheriv('aes-256-gcm', key, sealed.subarray(0, 12));
  if (aad) d.setAAD(aad);
  d.setAuthTag(sealed.subarray(sealed.length - 16));
  return Buffer.concat([d.update(sealed.subarray(12, sealed.length - 16)), d.final()]);
}
const hmac = (key: Buffer, data: string) => crypto.createHmac('sha256', key).update(data, 'utf8').digest();

export class FieldCipher {
  private indexKey: Buffer;
  constructor(private institutionId: string, readonly version: number, private dataKey: Buffer) {
    this.indexKey = hmac(dataKey, 'tuitionhub-blind-index-v1');
  }
  private aad(field: string) { return Buffer.from(`${this.institutionId}|${field}`, 'utf8'); }
  encrypt(field: string, plain: string | null | undefined): string | null | undefined {
    if (plain == null || plain === '') return plain;
    return `e1.${this.version}.${b64(seal(this.dataKey, Buffer.from(plain, 'utf8'), this.aad(field)))}`;
  }
  decrypt(field: string, stored: string | null | undefined): string | null | undefined {
    if (!stored || !stored.startsWith('e1.')) return stored;
    const m = /^e1\.(\d+)\.(.+)$/.exec(stored);
    if (!m) throw new Error('Encrypted value is damaged');
    const v = m[1], body = m[2];
    if (Number(v) !== this.version) throw new Error('Value was encrypted with key version ' + v);
    return open(this.dataKey, unb64(body), this.aad(field)).toString('utf8');
  }
  blindIndex(field: string, value: string | null | undefined): string | null {
    if (!value || !value.trim()) return null;
    return b64(hmac(this.indexKey, `${field}|${normalise(field, value)}`).subarray(0, 16));
  }
}
export function normalise(field: string, v: string) {
  if (field.includes('phone')) { const d = v.replace(/\D/g, ''); return d.length > 10 ? d.slice(-10) : d; }
  return v.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();
}

// ---------------------------------------------------------------- per-institution keys (envelope encryption)
function masterKeys(): Buffer[] {
  const { masterKey, previousMasterKey } = config().crypto;
  return [masterKey, previousMasterKey].filter(Boolean).map((k) => {
    const b = unb64(k);
    if (b.length !== 32) throw new Error('DATA_MASTER_KEY must be 32 random bytes in base64 (openssl rand -base64 32)');
    return b;
  });
}
export const masterId = (k: Buffer) => sha256(b64(k)).slice(0, 12);
const wrapAad = (iid: string, v: number) => Buffer.from(`data-key|${iid}|${v}`, 'utf8');
const cache = new Map<string, { at: number; c: FieldCipher }>();

/** Creates the institution's data key if it has none. Runs in the institution's own context (RLS). */
export async function ensureKey(iid: string, tx?: Tx) {
  const work = async (t: Tx) => {
    const ex = await t.one('select 1 from tuitionhub.institution_keys where institution_id = $1', [iid]);
    if (ex) return;
    const master = masterKeys()[0];
    await t.query('insert into tuitionhub.institution_keys (institution_id, version, wrapped_key, master_key_id) values ($1, 1, $2, $3) on conflict do nothing',
      [iid, b64(seal(master, crypto.randomBytes(32), wrapAad(iid, 1))), masterId(master)]);
    log.info(`CRYPTO: data key v1 created for institution ${mask.id(iid)} (wrapped with master key ${masterId(master)})`);
  };
  return tx ? work(tx) : tenant(iid, work);
}

export async function cipherFor(iid: string): Promise<FieldCipher> {
  const hit = cache.get(iid);
  if (hit && Date.now() - hit.at < 600_000) return hit.c;
  const c = await tenant(iid, async (t) => {
    const sql = 'select version, wrapped_key, master_key_id from tuitionhub.institution_keys where institution_id = $1 and retired_at is null order by version desc limit 1';
    let r = await t.one<{ version: number; wrapped_key: string; master_key_id: string }>(sql, [iid]);
    if (!r) { await ensureKey(iid, t); r = await t.one(sql, [iid]); }
    const master = masterKeys().find((k) => masterId(k) === r!.master_key_id);
    if (!master) throw new Error('The master key that protects this institution\'s data is not loaded');
    return new FieldCipher(iid, r!.version, open(master, unb64(r!.wrapped_key), wrapAad(iid, r!.version)));
  });
  cache.set(iid, { at: Date.now(), c });
  return c;
}
