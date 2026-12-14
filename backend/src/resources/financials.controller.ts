import { Controller, Get, Inject, Query, UseGuards } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import { RequireAnyRole } from '../auth/roles.guard.js';
import { SessionGuard } from '../auth/session.guard.js';
import { FINANCIAL_READERS } from '../users/roles.js';
import { FinancialsService } from './financials.service.js';
import { type FinancialsCountsQuery, type FinancialsQuery, financialsCountsQuery, financialsQuery } from './invoices.schemas.js';

/** The Financials page: both kinds of invoice as one list, the counts on its tiles, and the orders ready to bill. */
@Controller('financials')
// Decorators apply from the bottom up: the session check has to come before the role check.
@RequireAnyRole(...FINANCIAL_READERS)
@UseGuards(SessionGuard, ThrottlerGuard)
export class FinancialsController {
  constructor(@Inject(FinancialsService) private readonly financials: FinancialsService) {}

  @Get()
  getInvoices(@Query({ schema: financialsQuery }) query: FinancialsQuery) {
    return this.financials.list(query);
  }

  // The fixed paths are their own routes, so none can be taken for an id.
  @Get('counts')
  getCounts(@Query({ schema: financialsCountsQuery }) query: FinancialsCountsQuery) {
    return this.financials.counts(query);
  }

  @Get('billable')
  getBillableOrders() {
    return this.financials.billable();
  }
}
