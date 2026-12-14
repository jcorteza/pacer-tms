import { eq } from 'drizzle-orm';
import type { Db } from '../db/db.js';
import { users } from '../db/schema.js';
import type { Role } from './roles.js';

/** The user's roles as they are now, read from the database so a change takes effect at once. None for an unknown user. */
export async function rolesOf(db: Pick<Db, 'select'>, userId: string): Promise<Role[]> {
  const [user] = await db.select({ roles: users.roles }).from(users).where(eq(users.id, userId));
  return user?.roles ?? [];
}

/** Whether any of `roles` is one of `allowed`. */
export const hasAnyRole = (roles: readonly Role[], allowed: readonly Role[]) => roles.some((role) => allowed.includes(role));
