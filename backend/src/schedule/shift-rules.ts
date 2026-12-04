/** What makes a shift acceptable, and how the audit log words what happened to it. */
import { BadRequestException } from '@nestjs/common';
import type { TimeOffType } from '../db/schema.js';
import { PRESETS, type PresetId } from './presets.js';

const HOUR = 3_600_000;
const DEFAULT_MAX_HOURS = 12;
const OVERRIDE_MAX_HOURS = 18;

export type Hours = { startsAt: Date; endsAt: Date };
export type TimeOffRecord = { userId: string; type: TimeOffType; startDate: string; endDate: string };

export const refuse = (message: string): never => {
  throw new BadRequestException(message);
};

const zoned = (at: Date, timeZone: string) => Temporal.Instant.fromEpochMilliseconds(at.getTime()).toZonedDateTimeISO(timeZone);

export const dateOf = (at: Date, timeZone: string) => zoned(at, timeZone).toPlainDate().toString();

const timeOf = (at: Date, timeZone: string) => zoned(at, timeZone).toPlainTime().toString({ smallestUnit: 'minute' });

export const clockRange = ({ startsAt, endsAt }: Hours, timeZone: string) => `${timeOf(startsAt, timeZone)}–${timeOf(endsAt, timeZone)}`;

export const lengthInHours = ({ startsAt, endsAt }: Hours) => (endsAt.getTime() - startsAt.getTime()) / HOUR;

export const isLong = (hours: Hours) => lengthInHours(hours) > DEFAULT_MAX_HOURS;

export const isAdjusted = (preset: PresetId, hours: Hours, timeZone: string) =>
  clockRange(hours, timeZone) !== `${PRESETS[preset].from}–${PRESETS[preset].to}`;

/** "Wed 18" */
export function dayName(date: string) {
  const day = Temporal.PlainDate.from(date);
  return `${['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'][day.dayOfWeek - 1]} ${day.day}`;
}

export function checkLength(hours: Hours, allowLongShift = false) {
  if (hours.endsAt <= hours.startsAt) refuse('a shift must end after it starts');
  if (lengthInHours(hours) > OVERRIDE_MAX_HOURS) refuse(`a shift can't be longer than ${OVERRIDE_MAX_HOURS}h`);
  if (isLong(hours) && !allowLongShift) refuse(`shifts over ${DEFAULT_MAX_HOURS}h need to be allowed`);
}

/**
 * Nobody is given or changed a shift on a day they have time off (read from the stand-in for an HR system),
 * and none may run on past midnight into vacation or leave.
 */
export function checkTimeOff(records: TimeOffRecord[], hours: Hours, timeZone: string) {
  const start = dateOf(hours.startsAt, timeZone);
  // The last moment worked, so that ending exactly at midnight doesn't reach the next day.
  const last = dateOf(new Date(hours.endsAt.getTime() - 1), timeZone);
  const covers = (r: TimeOffRecord, date: string) => r.startDate <= date && date <= r.endDate;

  const clash = records.find((r) => covers(r, start) || (r.type !== 'sick' && covers(r, last)));
  if (!clash) return;
  const what = clash.type === 'sick' ? 'they called in' : `they're on ${clash.type}`;
  refuse(`${what} on ${dayName(covers(clash, start) ? start : last)}`);
}
