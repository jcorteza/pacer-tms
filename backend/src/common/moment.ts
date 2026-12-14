import { z } from 'zod';

/** A moment with its time and offset, such as `2026-11-19T14:30:00-08:00`. A bare date or a time with no offset could mean different moments. */
export const moment = z.iso.datetime({ offset: true }).transform((value) => new Date(value));
