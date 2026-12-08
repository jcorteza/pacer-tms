import { Injectable } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { and, count, desc, eq, isNull, ne, notInArray, sql } from 'drizzle-orm';
import type { Db } from '../db/db.js';
import type { OrderStatus } from '../db/schema/orders.js';
import { invoices, orders } from '../db/schema.js';

/** Order statuses that mean nothing more is to be done. */
const FINISHED_ORDERS: OrderStatus[] = ['closed', 'fulfilled'];
/** Any other invoice status leaves it open. */
const PAID_INVOICE = 'payment received';

@Injectable()
export class ClientActivityService {
  constructor(@InjectDrizzle() private readonly db: Db) {}

  /** Never cached: it changes with orders and invoices, not with the client. */
  async summarizeActivity(clientId: string) {
    const theirOrders = and(eq(orders.clientId, clientId), isNull(orders.deletedAt));
    const [[{ openOrders }], [latestOrder], [unpaid]] = await Promise.all([
      this.db
        .select({ openOrders: count() })
        .from(orders)
        .where(and(theirOrders, notInArray(orders.status, FINISHED_ORDERS))),
      this.db
        .select({ id: orders.id, createdAt: orders.createdAt })
        .from(orders)
        .where(theirOrders)
        .orderBy(desc(orders.createdAt), desc(orders.id))
        .limit(1),
      this.db
        .select({
          openInvoices: count(),
          // Paid amounts aren't recorded, so a partly paid invoice counts in full.
          outstanding: sql<string>`coalesce(sum(${invoices.amount}), 0)::numeric(12, 2)`,
        })
        .from(invoices)
        .where(and(eq(invoices.clientId, clientId), isNull(invoices.deletedAt), ne(invoices.status, PAID_INVOICE))),
    ]);
    return { openOrders, ...unpaid, latestOrder: latestOrder ?? null };
  }
}
