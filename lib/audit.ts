import { platform } from './db';
/** Append-only activity log (the app login cannot change or delete rows). */
export async function audit(institutionId: string | null, userId: string | null, userName: string | null, action: string, entity: string, entityId: string | null, summary: string, ip: string) {
  await platform((t) => t.query(`insert into tuitionhub.audit_log (institution_id, user_id, user_name, action, entity, entity_id, summary, ip)
    values ($1, $2, $3, $4, $5, $6, $7, $8)`, [institutionId, userId, userName, action, entity, entityId, (summary ?? '').slice(0, 500), ip]));
}
