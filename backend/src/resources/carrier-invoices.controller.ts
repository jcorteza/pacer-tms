import { Body, Controller, Delete, Get, HttpCode, Inject, Param, ParseIntPipe, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { RequireAnyRole } from '../auth/roles.guard.js';
import { SessionGuard } from '../auth/session.guard.js';
import { pageQuery } from '../common/crud/crud.schemas.js';
import { CrudService } from '../common/crud/crud.service.js';
import { type RemoveReason, removeReason } from '../common/crud/remove-reason.js';
import { FINANCIAL_READERS, FINANCIAL_WRITERS } from '../users/roles.js';
import { CARRIER_INVOICES, CarrierInvoicesService } from './carrier-invoices.service.js';
import {
  type CarrierInvoiceChanges,
  type NewCarrierInvoice,
  carrierInvoiceChanges,
  newCarrierInvoice,
} from './invoices.schemas.js';

/**
 * Every route needs a signed-in session, and each user's requests to a route are rate limited. Operations Management
 * and Accounting read the carriers' invoices; Accounting records and corrects them, and a delete says why.
 */
@Controller('carrier-invoices')
// Decorators apply from the bottom up: the session check has to come before the role check.
@RequireAnyRole(...FINANCIAL_READERS)
@UseGuards(SessionGuard, ThrottlerGuard)
export class CarrierInvoicesController {
  constructor(
    @Inject(CrudService) private readonly crud: CrudService,
    @Inject(CarrierInvoicesService) private readonly carrierInvoices: CarrierInvoicesService,
  ) {}

  @Get()
  getCarrierInvoices(@Query({ schema: pageQuery }) query: { page: number }) {
    return this.crud.list(CARRIER_INVOICES, query.page);
  }

  @Get(':id')
  getCarrierInvoice(@Param('id', ParseIntPipe) id: number) {
    return this.carrierInvoices.get(id);
  }

  @Post()
  @RequireAnyRole(...FINANCIAL_WRITERS)
  createCarrierInvoice(@Body({ schema: newCarrierInvoice }) invoice: NewCarrierInvoice, @CurrentUser() userId: string) {
    return this.carrierInvoices.create(userId, invoice);
  }

  @Patch(':id')
  @RequireAnyRole(...FINANCIAL_WRITERS)
  updateCarrierInvoice(
    @Param('id', ParseIntPipe) id: number,
    @Body({ schema: carrierInvoiceChanges }) changes: CarrierInvoiceChanges,
    @CurrentUser() userId: string,
  ) {
    return this.carrierInvoices.update(userId, id, changes);
  }

  @Delete(':id')
  @HttpCode(204)
  @RequireAnyRole(...FINANCIAL_WRITERS)
  deleteCarrierInvoice(@Param('id', ParseIntPipe) id: number, @Body({ schema: removeReason }) { reason }: RemoveReason, @CurrentUser() userId: string) {
    return this.crud.remove(CARRIER_INVOICES, userId, id, reason);
  }
}
