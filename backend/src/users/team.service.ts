import { Injectable } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { count, eq } from 'drizzle-orm';
import { buildPage, pageWindow } from '../common/pagination.js';
import type { Db } from '../db/db.js';
import { users } from '../db/schema.js';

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
    const where = eq(users.managerId, userId);
    const [rows, [{ total }]] = await Promise.all([
      this.db.select(reporteeColumns).from(users).where(where).orderBy(users.lastName, users.firstName, users.id).limit(limit).offset(offset),
      this.db.select({ total: count() }).from(users).where(where),
    ]);
    return buildPage(rows, { total, page, pageSize });
  }
}
