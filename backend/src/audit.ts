import { type Db, query } from './db.js';

/** Tarixga yozish. Doim asosiy o'zgarish bilan bitta tranzaksiyada chaqiriladi. */
export async function audit(
  db: Db,
  actorId: number | null,
  action: string,
  entity: string,
  entityId: number | null,
  data: Record<string, unknown> = {},
) {
  await query(
    `INSERT INTO audit_log (actor_id, action, entity, entity_id, data) VALUES ($1, $2, $3, $4, $5)`,
    [actorId, action, entity, entityId, JSON.stringify(data)],
    db,
  );
}
