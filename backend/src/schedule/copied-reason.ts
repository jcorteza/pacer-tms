import { and, desc, eq, isNotNull } from 'drizzle-orm';
import type { Tx } from '../db/db.js';
import { shifts, statusChangeLog } from '../db/schema.js';
import { refuse } from './shift-rules.js';

/** The reason logged for the shift being copied; copying from another warehouse isn't allowed. */
export async function copiedReason(tx: Tx, warehouseId: number, shiftId: number) {
  const [source] = await tx
    .select({ id: shifts.id })
    .from(shifts)
    .where(and(eq(shifts.id, shiftId), eq(shifts.warehouseId, warehouseId)));
  if (!source) refuse("shifts can't be copied from another warehouse");

  const [entry] = await tx
    .select({ reason: statusChangeLog.reason })
    .from(statusChangeLog)
    .where(and(eq(statusChangeLog.entityType, 'shift'), eq(statusChangeLog.entityId, String(shiftId)), isNotNull(statusChangeLog.reason)))
    .orderBy(desc(statusChangeLog.id))
    .limit(1);
  return entry?.reason ?? null;
}
