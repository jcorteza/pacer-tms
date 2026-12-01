import { z } from 'zod';
import { pageQuery } from '../common/crud/crud.schemas.js';
import { ROLES } from './roles.js';
import { email, managerId, password, phone, requiredText } from './user-fields.schemas.js';

const role = z.enum(ROLES);
const hasFields = (body: object) => Object.keys(body).length > 0;

/** What a manager may set about a user, both when creating and when editing. */
const profile = {
  firstName: requiredText('First name'),
  lastName: requiredText('Last name'),
  email,
  title: requiredText('Title'),
  location: requiredText('Location'),
  /** Optional; null clears them. */
  phone: phone.nullable().optional(),
  managerId: managerId.nullable().optional(),
};

export const createUserBody = z.strictObject({ ...profile, password, roles: z.array(role).min(1) });

/** Profile fields only: passwords go through their own endpoint, roles through theirs. */
export const updateUserBody = z.strictObject(profile).partial().refine(hasFields, 'Provide at least one field to update');

export const changePasswordBody = z.strictObject({ currentPassword: z.string().min(1), newPassword: password });

export const settingsBody = z.record(z.string(), z.unknown());

export const addRoleBody = z.strictObject({ role });

export const roleParam = role;

/** `?page=` plus an optional `?role=` that keeps only users holding that role. */
export const listUsersQuery = pageQuery.extend({ role: role.optional() });
