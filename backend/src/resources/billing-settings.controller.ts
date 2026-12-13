import { Body, Controller, Get, Inject, Patch, UseGuards } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { RequireAnyRole } from '../auth/roles.guard.js';
import { SessionGuard } from '../auth/session.guard.js';
import { BILLING_EDITORS, FINANCIAL_READERS } from '../users/roles.js';
import { BillingSettingsService } from './billing-settings.service.js';
import { type BillingChanges, billingChanges } from './invoices.schemas.js';

/** The company's markup and late fee. Operations Management and Accounting read them; Accounting Management changes them. */
@Controller('billing-settings')
// Decorators apply from the bottom up: the session check has to come before the role check.
@RequireAnyRole(...FINANCIAL_READERS)
@UseGuards(SessionGuard, ThrottlerGuard)
export class BillingSettingsController {
  constructor(@Inject(BillingSettingsService) private readonly settings: BillingSettingsService) {}

  @Get()
  getSettings() {
    return this.settings.get();
  }

  @Patch()
  @RequireAnyRole(...BILLING_EDITORS)
  updateSettings(@Body({ schema: billingChanges }) changes: BillingChanges, @CurrentUser() userId: string) {
    return this.settings.update(userId, changes);
  }
}
