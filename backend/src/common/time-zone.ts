import { z } from 'zod';

const ZONES = new Set(Intl.supportedValuesOf('timeZone'));

/** An IANA zone name such as America/Denver; offsets like -07:00 are refused because they ignore daylight saving. */
export const timeZone = z.string().refine((value) => ZONES.has(value), 'Time zone must be a name such as America/Denver');
