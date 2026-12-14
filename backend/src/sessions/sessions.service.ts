import { ForbiddenException, Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { eq } from 'drizzle-orm';
import { cache } from '../common/cache/ttl-cache.js';
import type { Db } from '../db/db.js';
import { sessions, users } from '../db/schema.js';
import { seedDatabase } from '../db/seed/index.js';
import { verifyPassword } from '../users/password.js';

type SessionRow = typeof sessions.$inferSelect;
type UserRow = typeof users.$inferSelect;

/** A session as clients see it: the row plus its user, never the password hash. */
const withUser = (session: SessionRow, { id, firstName, lastName, email, roles }: UserRow) => ({
  ...session,
  user: { id, firstName, lastName, email, roles },
});

@Injectable()
export class SessionsService {
  constructor(@InjectDrizzle() private readonly db: Db) {}

  /** Same 401 for an unknown email and a wrong password, so neither reveals which accounts exist. */
  async login(email: string, password: string) {
    const [user] = await this.db.select().from(users).where(eq(users.email, email));
    if (!user || !(await verifyPassword(password, user.passwordHash))) {
      throw new UnauthorizedException('Invalid email or password');
    }
    const [session] = await this.db.insert(sessions).values({ userId: user.id }).returning();
    return withUser(session, user);
  }

  /**
   * Demo mode: no credentials. DELETES EVERY ROW in the database, reseeds the sample data and signs in as its
   * Demo User, so each demo starts clean and earlier sessions end. One transaction: if reseeding fails, nothing changes.
   */
  async startDemo() {
    const demo = await this.db.transaction(async (tx) => {
      const user = await seedDatabase(tx, { reset: true });
      const [session] = await tx.insert(sessions).values({ userId: user.id, isDemoUser: true }).returning();
      return withUser(session, user);
    });
    // Everything cached came from the data just replaced.
    cache.clear();
    return demo;
  }

  /** Demo mode has no accounts to sign in to, so credentials are refused rather than checked. */
  refuseLogin(): never {
    throw new ForbiddenException('Login is disabled in demo mode');
  }

  /** Logging out removes the row outright (sessions are the one hard delete). */
  async logout(id: string) {
    const removed = await this.db.delete(sessions).where(eq(sessions.id, id)).returning({ id: sessions.id });
    if (removed.length === 0) throw new NotFoundException();
  }
}
