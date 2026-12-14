import { z } from 'zod';

/** The rules for the things a person can type about their account. */

const PASSWORD_MIN = 8;
const PASSWORD_MAX = 64;

/** Compared in lowercase, so signing in ignores capitals. */
export const email = z
  .string({ error: 'Email is required' })
  .trim()
  .toLowerCase()
  .pipe(z.email('Email must be a valid email address'));

export const password = z
  .string({ error: 'Password is required' })
  .min(PASSWORD_MIN, `Password must be at least ${PASSWORD_MIN} characters`)
  .max(PASSWORD_MAX, `Password must be ${PASSWORD_MAX} characters or fewer`);
