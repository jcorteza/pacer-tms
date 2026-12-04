import { and, eq } from 'drizzle-orm';
import type { Tx } from '../db/db.js';
import { shifts } from '../db/schema.js';
import { loggedReasons } from './logged-reasons.js';
import { refuse } from './shift-rules.js';

/** The reason logged for the shift being copied; copying from another warehouse isn't allowed. */
export async function copiedReason(tx: Tx, warehouseId: number, shiftId: number) {
  const [source] = await tx
    .select({ id: shifts.id })
    .from(shifts)
    .where(and(eq(shifts.id, shiftId), eq(shifts.warehouseId, warehouseId)));
  if (!source) refuse("shifts can't be copied from another warehouse");

  return (await loggedReasons(tx, [shiftId])).get(shiftId) ?? null;
}
