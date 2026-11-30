import { Injectable } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { and, count, eq } from 'drizzle-orm';
import { buildPage, pageWindow } from '../common/pagination.js';
import type { Db } from '../db/db.js';
import { sessions, users } from '../db/schema.js';
import { DEMO_USER_EMAIL } from './demo-user.js';

/** What a manager sees about a reportee: work details only, never the password hash or settings. */
const reporteeColumns = {
  id: users.id,
  firstName: users.firstName,
  lastName: users.lastName,
  title: users.title,
  email: users.email,
  phone: users.phone,
  location: users.location,
  roles: users.roles,
};

@Injectable()
export class TeamService {
  constructor(@InjectDrizzle() private readonly db: Db) {}

  async list(userId: string, page: number) {
    const pageSize = 50;
    const { limit, offset } = pageWindow(page, pageSize);
    const managerId = await this.teamOwner(userId);
    if (!managerId) return buildPage([], { total: 0, page, pageSize });

    const where = eq(users.managerId, managerId);
    const [rows, [{ total }]] = await Promise.all([
      this.db.select(reporteeColumns).from(users).where(where).orderBy(users.lastName, users.firstName, users.id).limit(limit).offset(offset),
      this.db.select({ total: count() }).from(users).where(where),
    ]);
    return buildPage(rows, { total, page, pageSize });
  }

  /**
   * Whose reportees to show: the caller's own, except that a demo visitor sees the seeded Demo User's.
   * Each visit creates its own user, so nobody reports to it. Returns undefined if that user was never seeded.
   */
  private async teamOwner(userId: string) {
    const [demoSession] = await this.db
      .select({ id: sessions.id })
      .from(sessions)
      .where(and(eq(sessions.userId, userId), eq(sessions.isDemoUser, true)))
      .limit(1);
    if (!demoSession) return userId;

    const [seeded] = await this.db.select({ id: users.id }).from(users).where(eq(users.email, DEMO_USER_EMAIL));
    return seeded?.id;
  }
}
