import { Inject, Injectable } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { eq } from 'drizzle-orm';
import type { Db } from '../db/db.js';
import { billingSettings } from '../db/schema.js';
import { StatusChangeLogService } from '../status-change-log/status-change-log.service.js';
import type { BillingChanges } from './invoices.schemas.js';

/** What the company starts with: a 20% markup on carrier cost, and a late fee of 1.5% a month. */
const STARTING = { id: 1, markupPercent: '20.00', lateFeeMonthlyPercent: '1.50' };

/** The company's billing rules. There is one row, made the first time it is read. */
@Injectable()
export class BillingSettingsService {
  constructor(
    @InjectDrizzle() private readonly db: Db,
    @Inject(StatusChangeLogService) private readonly auditLog: StatusChangeLogService,
  ) {}

  async get() {
    await this.db.insert(billingSettings).values(STARTING).onConflictDoNothing();
    const [{ markupPercent, lateFeeMonthlyPercent }] = await this.db.select().from(billingSettings).where(eq(billingSettings.id, 1));
    return { markupPercent, lateFeeMonthlyPercent };
  }

  async update(userId: string, changes: BillingChanges) {
    await this.get();
    const values = {
      ...(changes.markupPercent !== undefined && { markupPercent: changes.markupPercent.toFixed(2) }),
      ...(changes.lateFeeMonthlyPercent !== undefined && { lateFeeMonthlyPercent: changes.lateFeeMonthlyPercent.toFixed(2) }),
    };
    await this.db.transaction(async (tx) => {
      await tx.update(billingSettings).set(values).where(eq(billingSettings.id, 1));
      await this.auditLog.record(tx, { entityType: 'billing-settings', entityId: '1', action: 'update', userId, description: 'Changed the billing settings' });
    });
    return this.get();
  }
}
