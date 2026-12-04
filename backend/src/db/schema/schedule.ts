import { sql } from 'drizzle-orm';
import { check, date, index, integer, pgTable, text, uuid } from 'drizzle-orm/pg-core';
import { deletedAt, intId, timestamptz } from './columns.js';
import { users } from './users.js';
import { warehouseCodes } from './warehouses.js';

export const TIME_OFF_TYPES = ['vacation', 'sick', 'leave'] as const;
export const CURRENT_STATUSES = ['on_shift', 'training', 'lunch', 'break', 'off'] as const;
export type TimeOffType = (typeof TIME_OFF_TYPES)[number];
export type CurrentStatus = (typeof CURRENT_STATUSES)[number];

const userId = () =>
  uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' });

const isOneOf = (column: string, values: readonly string[]) =>
  sql`${sql.identifier(column)} in (${sql.raw(values.map((v) => `'${v}'`).join(', '))})`;

export const shifts = pgTable(
  'shifts',
  {
    id: intId(),
    deletedAt: deletedAt(),
    userId: userId(),
    /**
     * The preset the shift started from; its hours may since have been adjusted. Plain text, as presets are
     * to become configurable and a company may name its own.
     */
    preset: text('preset').notNull(),
    /** Kept on the shift so past schedules, and their time zone, stay put if the person moves. */
    warehouseId: integer('warehouse_id')
      .notNull()
      .references(() => warehouseCodes.id),
    startsAt: timestamptz('starts_at').notNull(),
    endsAt: timestamptz('ends_at').notNull(),
  },
  (t) => [
    check('shifts_ends_after_start', sql`${t.endsAt} > ${t.startsAt}`),
    check('shifts_at_most_18_hours', sql`${t.endsAt} - ${t.startsAt} <= interval '18 hours'`),
    index('shifts_warehouse_start').on(t.warehouseId, t.startsAt),
  ],
);

/**
 * STAND-IN, NOT A WORKING FEATURE: time off would come from an HR integration such as Workday.
 * Pacer only reads this table; nothing but the seed writes to it.
 */
export const timeOff = pgTable(
  'time_off',
  {
    id: intId(),
    userId: userId(),
    type: text('type').$type<TimeOffType>().notNull(),
    /** Whole days, both included. */
    startDate: date('start_date').notNull(),
    endDate: date('end_date').notNull(),
  },
  (t) => [
    check('time_off_type', isOneOf('type', TIME_OFF_TYPES)),
    check('time_off_dates', sql`${t.endDate} >= ${t.startDate}`),
  ],
);

/**
 * STAND-IN, NOT A WORKING FEATURE: what someone is doing right now would come from a third-party integration,
 * and a production company wouldn't hold it in Pacer. Nothing but the seed writes to it. No row means off.
 */
export const userStatuses = pgTable(
  'user_statuses',
  {
    id: intId(),
    userId: userId().unique(),
    status: text('status').$type<CurrentStatus>().notNull(),
  },
  () => [check('user_statuses_status', isOneOf('status', CURRENT_STATUSES))],
);
