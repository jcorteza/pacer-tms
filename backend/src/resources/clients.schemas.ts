import { z } from 'zod';
import { usState } from '../common/us-states.js';

const required = z.string().trim().min(1);

const contact = z.strictObject({ name: required, email: z.string().trim().pipe(z.email()), phone: required });

/** What a client's fields must be, beyond their column types. */
export const clientFields = {
  // One space between words, so the unique name rule can't be dodged with extra ones.
  name: z.string().transform((name) => name.trim().replace(/\s+/g, ' ')).pipe(z.string().min(1)),
  address: required,
  city: required,
  state: usState,
  zip: z.string().trim().regex(/^\d{5}$/, 'ZIP code must be 5 digits'),
  billingContact: contact.nullish(),
  shippingContact: contact,
};
