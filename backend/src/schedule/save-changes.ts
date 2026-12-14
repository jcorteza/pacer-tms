/**
 * One save of shift changes. Every change is checked first, so a refusal can report all that failed;
 * only when none did are they written and logged. Runs inside the caller's transaction.
 */
import { BadRequestException } from '@nestjs/common';
import { and, eq, gte, inArray, isNull, or, sql } from 'drizzle-orm';
import type { Tx } from '../db/db.js';
import { shifts, timeOff, users } from '../db/schema.js';
import type { StatusChangeLogService } from '../status-change-log/status-change-log.service.js';
import { copiedReason } from './copied-reason.js';
import { PRESETS, type PresetId } from './presets.js';
import type { SaveBody } from './schedule.schemas.js';
import { checkLength, checkTimeOff, clockRange, dateOf, dayName, type Hours, isAdjusted, isLong, lengthInHours, refuse } from './shift-rules.js';
import { isRegularWarehouse } from './staff.js';

type Warehouse = { id: number; timezone: string };
type Create = SaveBody['create'][number];
type Update = SaveBody['update'][number];
type SavedShift = typeof shifts.$inferSelect;
type Person = { id: string; firstName: string; lastName: string; warehouseId: number | null; schedulable: boolean };

/** A checked change, waiting to be written. */
type Write = () => Promise<void>;

export type SaveContext = {
  tx: Tx;
  auditLog: StatusChangeLogService;
  warehouse: Warehouse;
  actorId: string;
};

/** What the checks need to know, read once. */
async function load({ tx, warehouse, actorId }: SaveContext, changes: SaveBody) {
  const zone = warehouse.timezone;
  const now = Temporal.Instant.fromEpochMilliseconds(new Date().getTime()).toZonedDateTimeISO(zone);
  const startOfToday = new Date(now.startOfDay().epochMilliseconds);
  const touched = [...changes.update.map((u) => u.id), ...changes.delete];

  // Today onwards, plus whatever the save names, so a past shift can be reported as past.
  const saved = await tx
    .select()
    .from(shifts)
    .where(
      and(
        eq(shifts.warehouseId, warehouse.id),
        isNull(shifts.deletedAt),
        or(gte(shifts.startsAt, startOfToday), touched.length ? inArray(shifts.id, touched) : undefined),
      ),
    );

  const userIds = [...new Set([actorId, ...changes.create.map((c) => c.userId), ...saved.map((s) => s.userId)])];
  const people: Person[] = await tx
    .select({
      id: users.id,
      firstName: users.firstName,
      lastName: users.lastName,
      warehouseId: users.warehouseId,
      schedulable: sql<boolean>`${isRegularWarehouse}`,
    })
    .from(users)
    .where(inArray(users.id, userIds));
  const records = await tx.select().from(timeOff).where(inArray(timeOff.userId, userIds));

  return { today: now.toPlainDate().toString(), saved, people, records };
}

type Loaded = Awaited<ReturnType<typeof load>>;

/** How changes are described, in refusals and in the audit log. */
function wording({ warehouse, actorId }: SaveContext, { people }: Loaded) {
  const zone = warehouse.timezone;
  const person = (id: string) => people.find((p) => p.id === id);
  const name = (id: string) => (person(id) ? `${person(id)!.firstName} ${person(id)!.lastName}` : 'Unknown person');
  const actor = `${person(actorId)!.firstName} ${person(actorId)!.lastName.charAt(0)}.`;
  const day = (at: Date) => dayName(dateOf(at, zone));
  const presetName = (preset: string) => PRESETS[preset as PresetId].name;

  return {
    person,
    name,
    actor,
    day,
    presetName,
    /** "Jun Park, Early on Wed 18" */
    subject: (userId: string, preset: string, at: Date) => `${name(userId)}, ${presetName(preset)} on ${day(at)}`,
    /** "Wed 18 05:00–13:00 for Jun Park" */
    describe: (userId: string, hours: Hours) => `${day(hours.startsAt)} ${clockRange(hours, zone)} for ${name(userId)}`,
    adjustment: (userId: string, preset: string, before: string, after: Hours) =>
      `${actor} adjusted ${presetName(preset)} on ${day(after.startsAt)} from ${before} to ${clockRange(after, zone)} for ${name(userId)}`,
  };
}

type Words = ReturnType<typeof wording>;

type LogWrite = { action: 'create' | 'update' | 'delete'; description: string; reason: string | null };

/** Logs one change, and separately the override if the shift is a long one. */
async function log(context: SaveContext, words: Words, shiftId: number, write: LogWrite, written?: Hours & { userId: string }) {
  const { tx, auditLog, actorId } = context;
  const entry = { entityType: 'shift' as const, entityId: String(shiftId), userId: actorId, reason: write.reason };
  await auditLog.record(tx, { ...entry, action: write.action, description: write.description });

  if (!written || !isLong(written)) return;
  const description = `${words.actor} allowed a ${lengthInHours(written)}h shift, ${words.describe(written.userId, written)}`;
  await auditLog.record(tx, { ...entry, action: 'override-long-shift', description });
}

function checkNotPast(date: string, today: string) {
  if (date < today) refuse("it's in the past and can't be changed");
}

function checkHours({ warehouse }: SaveContext, { records }: Loaded, userId: string, hours: Hours & { allowLongShift?: boolean }) {
  checkLength(hours, hours.allowLongShift);
  checkTimeOff(records.filter((r) => r.userId === userId), hours, warehouse.timezone);
}

function planRemoval(context: SaveContext, loaded: Loaded, words: Words, shift: SavedShift): Write {
  checkNotPast(dateOf(shift.startsAt, context.warehouse.timezone), loaded.today);
  return async () => {
    await context.tx.update(shifts).set({ deletedAt: new Date() }).where(eq(shifts.id, shift.id));
    const description = `${words.actor} removed ${words.describe(shift.userId, shift)}`;
    await log(context, words, shift.id, { action: 'delete', description, reason: null });
  };
}

function planUpdate(context: SaveContext, loaded: Loaded, words: Words, shift: SavedShift, change: Update): Write {
  const zone = context.warehouse.timezone;
  const date = dateOf(shift.startsAt, zone);
  checkNotPast(date, loaded.today);
  if (dateOf(change.startsAt, zone) !== date) refuse("a shift's date can't change; remove it and add another");
  checkHours(context, loaded, shift.userId, change);

  const adjusted = isAdjusted(shift.preset as PresetId, change, zone);
  const reason = adjusted ? change.reason || refuse('enter a reason for the adjustment') : null;
  const description = adjusted
    ? words.adjustment(shift.userId, shift.preset, clockRange(shift, zone), change)
    : `${words.actor} reset ${words.describe(shift.userId, change)}`;

  return async () => {
    await context.tx.update(shifts).set({ startsAt: change.startsAt, endsAt: change.endsAt }).where(eq(shifts.id, shift.id));
    await log(context, words, shift.id, { action: 'update', description, reason }, { ...change, userId: shift.userId });
  };
}

/** `taken` holds each person, day and preset already spoken for, and gains this one. */
async function planCreation(context: SaveContext, loaded: Loaded, words: Words, shift: Create, taken: Set<string>): Promise<Write> {
  const { tx, warehouse } = context;
  const zone = warehouse.timezone;
  const date = dateOf(shift.startsAt, zone);
  checkNotPast(date, loaded.today);
  const worker = words.person(shift.userId);
  if (!worker?.schedulable || worker.warehouseId !== warehouse.id) refuse('only this warehouse’s staff can be scheduled here');
  checkHours(context, loaded, shift.userId, shift);

  const slot = `${shift.userId} ${date} ${shift.preset}`;
  if (taken.has(slot)) refuse('they already have that shift that day');
  taken.add(slot);

  const copied = shift.copiedFrom ? await copiedReason(tx, warehouse.id, shift.copiedFrom) : null;
  const adjusted = isAdjusted(shift.preset, shift, zone);
  const reason = adjusted ? shift.reason || copied || refuse('enter a reason for the adjustment') : null;
  const { from, to } = PRESETS[shift.preset];
  const description = adjusted
    ? words.adjustment(shift.userId, shift.preset, `${from}–${to}`, shift)
    : `${words.actor} added ${words.presetName(shift.preset)}, ${words.describe(shift.userId, shift)}`;

  return async () => {
    const { userId, preset, startsAt, endsAt } = shift;
    const [row] = await tx.insert(shifts).values({ userId, preset, startsAt, endsAt, warehouseId: warehouse.id }).returning();
    await log(context, words, row.id, { action: 'create', description, reason }, shift);
  };
}

/** Writes every change, or refuses the whole save, listing each change that failed and why. */
export async function saveChanges(context: SaveContext, changes: SaveBody) {
  const loaded = await load(context, changes);
  const words = wording(context, loaded);
  const zone = context.warehouse.timezone;
  const writes: Write[] = [];
  const failures: string[] = [];

  /** Checks one change, noting why if it's refused. */
  const check = async (subject: string, plan: () => Write | Promise<Write>) => {
    try {
      writes.push(await plan());
    } catch (error) {
      if (!(error instanceof BadRequestException)) throw error;
      failures.push(`${subject}: ${error.message}.`);
    }
  };

  const touched = [...changes.update.map((u) => u.id), ...changes.delete];
  const repeated = touched.filter((id, i) => touched.indexOf(id) !== i);
  for (const id of new Set(repeated)) failures.push(`Shift ${id}: it can only be changed once in a save.`);

  /** Runs `plan` on the saved shift with this id, if there is one. */
  const checkSaved = (id: number, plan: (shift: SavedShift) => Write) => {
    const shift = loaded.saved.find((s) => s.id === id);
    const subject = shift ? words.subject(shift.userId, shift.preset, shift.startsAt) : `Shift ${id}`;
    return check(subject, () => plan(shift ?? refuse("it's not a current shift at this warehouse")));
  };

  for (const id of changes.delete) await checkSaved(id, (shift) => planRemoval(context, loaded, words, shift));
  for (const change of changes.update) {
    await checkSaved(change.id, (shift) => planUpdate(context, loaded, words, shift, change));
  }

  // Who has which preset on which day, once the removals are taken into account.
  const taken = new Set(
    loaded.saved
      .filter((s) => !changes.delete.includes(s.id))
      .map((s) => `${s.userId} ${dateOf(s.startsAt, zone)} ${s.preset}`),
  );
  for (const shift of changes.create) {
    const subject = words.subject(shift.userId, shift.preset, shift.startsAt);
    await check(subject, () => planCreation(context, loaded, words, shift, taken));
  }

  if (failures.length) throw new BadRequestException(failures);
  // Removals come first, so a preset can be replaced in one save.
  for (const write of writes) await write();
}
