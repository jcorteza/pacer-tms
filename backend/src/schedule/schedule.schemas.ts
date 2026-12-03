import { z } from 'zod';

/** `?week=` names a week by its Monday. */
export const weekQuery = z.object({
  // `pipe` so the Monday check only ever sees a real date.
  week: z.iso.date().pipe(z.string().refine((day) => Temporal.PlainDate.from(day).dayOfWeek === 1, 'week must be a Monday')),
});
