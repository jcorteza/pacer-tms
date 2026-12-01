import { z } from 'zod';

/** The rules for each thing a person can type about a user, shared by every request that takes it. */

const TEXT_MAX = 100;
const PASSWORD_MIN = 8;
const PASSWORD_MAX = 64;
const PHONE_MAX = 30;
const PHONE_MIN_DIGITS = 7;

/** A required line of text, saved without surrounding spaces. `label` names the field in error messages. */
export const requiredText = (label: string) =>
  z
    .string({ error: `${label} is required` })
    .trim()
    .min(1, `${label} is required`)
    .max(TEXT_MAX, `${label} must be ${TEXT_MAX} characters or fewer`);

/** Stored in lowercase, so one address can't become two accounts and signing in ignores capitals. */
export const email = z
  .string({ error: 'Email is required' })
  .trim()
  .toLowerCase()
  .pipe(z.email('Email must be a valid email address'));

export const password = z
  .string({ error: 'Password is required' })
  .min(PASSWORD_MIN, `Password must be at least ${PASSWORD_MIN} characters`)
  .max(PASSWORD_MAX, `Password must be ${PASSWORD_MAX} characters or fewer`);

const PHONE_RULE = `Phone may use digits, spaces and + ( ) - . with at least ${PHONE_MIN_DIGITS} digits`;

export const phone = z
  .string({ error: PHONE_RULE })
  .trim()
  .max(PHONE_MAX, `Phone must be ${PHONE_MAX} characters or fewer`)
  .regex(/^[\d ()+.-]+$/, PHONE_RULE)
  .refine((value) => value.replace(/\D/g, '').length >= PHONE_MIN_DIGITS, PHONE_RULE);

export const managerId = z.uuid('Manager must be the id of a user');
