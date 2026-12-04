import { z } from 'zod';
import { PRESET_IDS } from './presets.js';

const instant = z.iso.datetime({ offset: true }).transform((value) => new Date(value));
const shiftId = z.int().positive();

/** What may be said about a shift's hours, whether it's new or being changed. */
const hours = {
  startsAt: instant,
  endsAt: instant,
  reason: z.string().trim().max(100).optional(),
  allowLongShift: z.boolean().optional(),
};

/** One save of a week. A saved shift's date, person and preset can't change, so an update has no field for them. */
export const saveBody = z.strictObject({
  create: z.array(z.strictObject({ userId: z.uuid(), preset: z.enum(PRESET_IDS), copiedFrom: shiftId.optional(), ...hours })),
  update: z.array(z.strictObject({ id: shiftId, ...hours })),
  delete: z.array(shiftId),
});

export type SaveBody = z.infer<typeof saveBody>;

/** `?week=` names a week by its Monday. */
export const weekQuery = z.object({
  // `pipe` so the Monday check only ever sees a real date.
  week: z.iso.date().pipe(z.string().refine((day) => Temporal.PlainDate.from(day).dayOfWeek === 1, 'week must be a Monday')),
});
