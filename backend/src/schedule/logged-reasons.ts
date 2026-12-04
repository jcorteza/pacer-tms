import { and, asc, eq, inArray, isNotNull } from 'drizzle-orm';
import type { Db } from '../db/db.js';
import { statusChangeLog } from '../db/schema.js';

/** The latest reason logged for each of these shifts; shifts without one are left out. */
export async function loggedReasons(db: Pick<Db, 'select'>, shiftIds: number[]) {
  if (shiftIds.length === 0) return new Map<number, string>();
  const entries = await db
    .select({ entityId: statusChangeLog.entityId, reason: statusChangeLog.reason })
    .from(statusChangeLog)
    .where(
      and(
        eq(statusChangeLog.entityType, 'shift'),
        inArray(statusChangeLog.entityId, shiftIds.map(String)),
        isNotNull(statusChangeLog.reason),
      ),
    )
    .orderBy(asc(statusChangeLog.id));
  // Oldest first, so a later entry replaces an earlier one.
  return new Map(entries.map((entry) => [Number(entry.entityId), entry.reason!]));
}
