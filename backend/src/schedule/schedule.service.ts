import { ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { and, asc, eq, gte, inArray, isNull, lt, lte, or, sql } from 'drizzle-orm';
import type { Db } from '../db/db.js';
import { type CurrentStatus, shifts, timeOff, userStatuses, users, warehouseCodes } from '../db/schema.js';
import { StatusChangeLogService } from '../status-change-log/status-change-log.service.js';
import { loggedReasons } from './logged-reasons.js';
import type { PresetId } from './presets.js';
import { saveChanges } from './save-changes.js';
import type { SaveBody } from './schedule.schemas.js';
import { isAdjusted } from './shift-rules.js';
import { isRegularWarehouse } from './staff.js';

const warehouseColumns = { id: warehouseCodes.id, name: warehouseCodes.name, timezone: warehouseCodes.timezone };

/** The instants a Monday-to-Sunday week covers on the warehouse's clock; daylight saving can change its length. */
function weekRange(monday: string, timeZone: string) {
  const start = Temporal.PlainDate.from(monday);
  const startOf = (day: Temporal.PlainDate) => new Date(day.toZonedDateTime(timeZone).epochMilliseconds);
  return { from: startOf(start), to: startOf(start.add({ days: 7 })), sunday: start.add({ days: 6 }).toString() };
}

@Injectable()
export class ScheduleService {
  constructor(
    @InjectDrizzle() private readonly db: Db,
    @Inject(StatusChangeLogService) private readonly auditLog: StatusChangeLogService,
  ) {}

  /** The warehouses this manager may schedule. */
  async warehouses(userId: string) {
    const seesAll = await this.isOperations(userId);
    return this.db
      .select(warehouseColumns)
      .from(warehouseCodes)
      .where(and(isNull(warehouseCodes.deletedAt), seesAll ? undefined : eq(warehouseCodes.managerId, userId)))
      .orderBy(asc(warehouseCodes.name), asc(warehouseCodes.id));
  }

  async week(userId: string, warehouseId: number, weekStart: string) {
    const warehouse = await this.accessibleWarehouse(userId, warehouseId);
    const { from, to, sunday } = weekRange(weekStart, warehouse.timezone);

    const weekShifts = await this.db
      .select({ id: shifts.id, userId: shifts.userId, preset: shifts.preset, startsAt: shifts.startsAt, endsAt: shifts.endsAt })
      .from(shifts)
      .where(and(eq(shifts.warehouseId, warehouseId), isNull(shifts.deletedAt), gte(shifts.startsAt, from), lt(shifts.startsAt, to)))
      .orderBy(asc(shifts.startsAt), asc(shifts.id));

    const staff = await this.staff(warehouseId, [...new Set(weekShifts.map((s) => s.userId))]);

    // Time off is read from the stand-in for an HR integration; see the schema.
    const staffIds = staff.map((person) => person.id);
    const weekTimeOff = staffIds.length
      ? await this.db
          .select({ userId: timeOff.userId, type: timeOff.type, startDate: timeOff.startDate, endDate: timeOff.endDate })
          .from(timeOff)
          .where(and(inArray(timeOff.userId, staffIds), lte(timeOff.startDate, sunday), gte(timeOff.endDate, weekStart)))
          .orderBy(asc(timeOff.startDate), asc(timeOff.userId))
      : [];

    return { warehouse, weekStart, staff, shifts: await this.withReasons(weekShifts, warehouse.timezone), timeOff: weekTimeOff };
  }

  /** Adds `adjustReason`: why a shift's hours differ from its preset's, or null when they don't. */
  private async withReasons<T extends { id: number; preset: string; startsAt: Date; endsAt: Date }>(list: T[], timeZone: string) {
    const adjusted = new Set(list.filter((s) => isAdjusted(s.preset as PresetId, s, timeZone)).map((s) => s.id));
    const reasons = await loggedReasons(this.db, [...adjusted]);
    return list.map((s) => ({ ...s, adjustReason: reasons.get(s.id) ?? null }));
  }

  /** Saves shift changes, all or none, and returns the viewed week as it now is. */
  async save(userId: string, warehouseId: number, weekStart: string, changes: SaveBody) {
    const warehouse = await this.accessibleWarehouse(userId, warehouseId);
    await this.db.transaction(async (tx) => {
      // One save at a time per warehouse, so two managers can't both pass the same check.
      await tx.select({ id: warehouseCodes.id }).from(warehouseCodes).where(eq(warehouseCodes.id, warehouseId)).for('update');
      await saveChanges({ tx, auditLog: this.auditLog, warehouse, actorId: userId }, changes);
    });
    return this.week(userId, warehouseId, weekStart);
  }

  /** The warehouse's current workers, plus anyone since moved who has a shift in the week being read. */
  private staff(warehouseId: number, scheduledIds: string[]) {
    const assigned = and(eq(users.warehouseId, warehouseId), isRegularWarehouse);
    return this.db
      .select({
        id: users.id,
        firstName: users.firstName,
        lastName: users.lastName,
        title: users.title,
        // From the stand-in for a third-party integration; see the schema.
        currentStatus: sql<CurrentStatus>`coalesce(${userStatuses.status}, 'off')`,
      })
      .from(users)
      .leftJoin(userStatuses, eq(userStatuses.userId, users.id))
      .where(scheduledIds.length ? or(assigned, inArray(users.id, scheduledIds)) : assigned)
      .orderBy(asc(users.lastName), asc(users.firstName), asc(users.id));
  }

  private async accessibleWarehouse(userId: string, warehouseId: number) {
    const [warehouse] = await this.db
      .select({ ...warehouseColumns, managerId: warehouseCodes.managerId })
      .from(warehouseCodes)
      .where(and(eq(warehouseCodes.id, warehouseId), isNull(warehouseCodes.deletedAt)));
    if (!warehouse) throw new NotFoundException();

    const { managerId, ...details } = warehouse;
    if (managerId !== userId && !(await this.isOperations(userId))) {
      throw new ForbiddenException('You do not manage this warehouse');
    }
    return details;
  }

  private async isOperations(userId: string) {
    const [user] = await this.db.select({ roles: users.roles }).from(users).where(eq(users.id, userId));
    return user?.roles.includes('Operations Management') ?? false;
  }
}
