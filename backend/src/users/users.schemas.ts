import { z } from 'zod';
import { pageQuery } from '../common/crud/crud.schemas.js';
import { ROLES } from './roles.js';
import { password } from './user-fields.schemas.js';

export const changePasswordBody = z.strictObject({ currentPassword: z.string().min(1), newPassword: password });

export const settingsBody = z.record(z.string(), z.unknown());

/** `?page=` plus an optional `?role=` that keeps only users holding that role. */
export const listUsersQuery = pageQuery.extend({ role: z.enum(ROLES).optional() });
