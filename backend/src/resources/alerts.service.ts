import { Inject, Injectable } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { eq } from 'drizzle-orm';
import type { Db } from '../db/db.js';
import { users } from '../db/schema.js';
import { FINANCIAL_READERS, ORDER_READERS } from '../users/roles.js';
import { FinancialsService } from './financials.service.js';
import { OrdersService } from './orders.service.js';
import { ShipmentsService } from './shipments.service.js';

/** How many records need attention on each page the user may open. */
export type Alerts = { financials?: number; shipments: number; orders?: number };

@Injectable()
export class AlertsService {
  constructor(
    @InjectDrizzle() private readonly db: Db,
    @Inject(FinancialsService) private readonly financials: FinancialsService,
    @Inject(ShipmentsService) private readonly shipments: ShipmentsService,
    @Inject(OrdersService) private readonly orders: OrdersService,
  ) {}

  /** Only the pages the user's roles may open. Never cached: it follows live status. */
  async forUser(userId: string): Promise<Alerts> {
    const [user] = await this.db.select({ roles: users.roles }).from(users).where(eq(users.id, userId));
    const roles = user?.roles ?? [];
    const may = (allowed: readonly string[]) => roles.some((role) => allowed.includes(role));

    const [financials, shipments, orders] = await Promise.all([
      may(FINANCIAL_READERS) ? this.financials.needingAttention() : undefined,
      this.shipments.needingAttention(),
      may(ORDER_READERS) ? this.orders.needingAttention() : undefined,
    ]);
    return { ...(financials !== undefined && { financials }), shipments, ...(orders !== undefined && { orders }) };
  }
}
