import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { count, eq, sql } from 'drizzle-orm';
import { isDemoMode } from '../common/demo-mode.js';
import { buildPage, pageWindow } from '../common/pagination.js';
import type { Db } from '../db/db.js';
import { users } from '../db/schema.js';
import { hashPassword, verifyPassword } from './password.js';
import type { Role } from './roles.js';

type UserRow = typeof users.$inferSelect;

/** A user as clients see it: never the password hash. */
const toPublic = ({ passwordHash: _hash, ...user }: UserRow) => user;

@Injectable()
export class UsersService {
  constructor(@InjectDrizzle() private readonly db: Db) {}

  async list(page: number, role?: Role) {
    const pageSize = 50;
    const { limit, offset } = pageWindow(page, pageSize);
    const where = role ? sql`${role} = any(${users.roles})` : undefined;
    const [rows, [{ total }]] = await Promise.all([
      this.db.select().from(users).where(where).orderBy(users.lastName, users.firstName, users.id).limit(limit).offset(offset),
      this.db.select({ total: count() }).from(users).where(where),
    ]);
    return buildPage(rows.map(toPublic), { total, page, pageSize });
  }

  async changePassword(id: string, currentPassword: string, newPassword: string) {
    if (isDemoMode()) throw new ForbiddenException('Password changes are disabled in demo mode');
    const user = await this.find(id);
    if (!(await verifyPassword(currentPassword, user.passwordHash))) {
      throw new ForbiddenException('Current password is incorrect');
    }
    await this.db.update(users).set({ passwordHash: await hashPassword(newPassword) }).where(eq(users.id, id));
  }

  /** Shallow merge: keys sent replace those keys, everything else is kept. */
  async mergeSettings(id: string, settings: Record<string, unknown>) {
    const [user] = await this.db
      .update(users)
      .set({ settings: sql`${users.settings} || ${JSON.stringify(settings)}::jsonb` })
      .where(eq(users.id, id))
      .returning();
    if (!user) throw new NotFoundException();
    return toPublic(user);
  }

  private async find(id: string) {
    const [user] = await this.db.select().from(users).where(eq(users.id, id));
    if (!user) throw new NotFoundException();
    return user;
  }
}
