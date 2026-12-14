import { z } from 'zod';
import { CARRIER_MODES, RATE_UNITS, SERVICE_LEVELS } from '../db/schema/carriers.js';

const required = z.string().trim().min(1);

/** Money as the API sends it: digits with up to two decimals, so never negative. */
const amount = z.string().trim().regex(/^\d+(\.\d{1,2})?$/, 'Enter an amount, such as 12.50');

/** What a carrier's fields must be, beyond their column types. */
export const carrierFields = {
  // One space between words, so the unique name rule can't be dodged with extra ones.
  name: z.string().transform((name) => name.trim().replace(/\s+/g, ' ')).pipe(z.string().min(1)),
  scac: z.string().trim().toUpperCase().regex(/^[A-Z]{2,4}$/, 'SCAC must be 2 to 4 letters').nullish(),
  contactName: required,
  contactPhone: required,
  contactEmail: z.string().trim().pipe(z.email()),
  // All three or none: the database checks that they come together.
  accountingContactName: required.nullish(),
  accountingContactEmail: z.string().trim().pipe(z.email()).nullish(),
  accountingContactPhone: required.nullish(),
  fmcsaNumber: required,
  modes: z.array(z.enum(CARRIER_MODES)).optional(),
  serviceLevels: z.array(z.enum(SERVICE_LEVELS)).optional(),
  routes: z.array(required).optional(),
  rate: amount.nullish(),
  rateUnit: z.enum(RATE_UNITS).nullish(),
  minimumCharge: amount.nullish(),
};
