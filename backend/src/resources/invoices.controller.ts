import { Body, Controller, Delete, Get, HttpCode, Inject, Param, ParseIntPipe, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { RequireAnyRole } from '../auth/roles.guard.js';
import { SessionGuard } from '../auth/session.guard.js';
import { pageQuery } from '../common/crud/crud.schemas.js';
import { CrudService } from '../common/crud/crud.service.js';
import { type RemoveReason, removeReason } from '../common/crud/remove-reason.js';
import { FINANCIAL_READERS, FINANCIAL_WRITERS } from '../users/roles.js';
import {
  type InvoiceChanges,
  type NewAdjustment,
  type NewCommunication,
  type NewInvoice,
  invoiceChanges,
  newAdjustment,
  newCommunication,
  newInvoice,
} from './invoices.schemas.js';
import { INVOICES, InvoicesService } from './invoices.service.js';

/**
 * Every route needs a signed-in session, and each user's requests to a route are rate limited. Operations Management
 * and Accounting read invoices; Accounting makes and changes them, and a delete says why.
 */
@Controller('invoices')
// Decorators apply from the bottom up: the session check has to come before the role check.
@RequireAnyRole(...FINANCIAL_READERS)
@UseGuards(SessionGuard, ThrottlerGuard)
export class InvoicesController {
  constructor(
    @Inject(CrudService) private readonly crud: CrudService,
    @Inject(InvoicesService) private readonly invoices: InvoicesService,
  ) {}

  @Get()
  getInvoices(@Query({ schema: pageQuery }) query: { page: number }) {
    return this.crud.list(INVOICES, query.page);
  }

  @Get(':id')
  getInvoice(@Param('id', ParseIntPipe) id: number) {
    return this.invoices.get(id);
  }

  @Post()
  @RequireAnyRole(...FINANCIAL_WRITERS)
  createInvoice(@Body({ schema: newInvoice }) { orderId }: NewInvoice, @CurrentUser() userId: string) {
    return this.invoices.create(userId, orderId);
  }

  @Patch(':id')
  @RequireAnyRole(...FINANCIAL_WRITERS)
  updateInvoice(@Param('id', ParseIntPipe) id: number, @Body({ schema: invoiceChanges }) changes: InvoiceChanges, @CurrentUser() userId: string) {
    return this.invoices.update(userId, id, changes);
  }

  @Post(':id/adjustments')
  @RequireAnyRole(...FINANCIAL_WRITERS)
  addAdjustment(@Param('id', ParseIntPipe) id: number, @Body({ schema: newAdjustment }) adjustment: NewAdjustment, @CurrentUser() userId: string) {
    return this.invoices.addAdjustment(userId, id, adjustment);
  }

  @Delete(':id/adjustments/:adjustmentId')
  @RequireAnyRole(...FINANCIAL_WRITERS)
  removeAdjustment(@Param('id', ParseIntPipe) id: number, @Param('adjustmentId', ParseIntPipe) adjustmentId: number, @CurrentUser() userId: string) {
    return this.invoices.removeAdjustment(userId, id, adjustmentId);
  }

  @Post(':id/communications')
  @RequireAnyRole(...FINANCIAL_WRITERS)
  addCommunication(@Param('id', ParseIntPipe) id: number, @Body({ schema: newCommunication }) communication: NewCommunication, @CurrentUser() userId: string) {
    return this.invoices.addCommunication(userId, id, communication);
  }

  @Delete(':id')
  @HttpCode(204)
  @RequireAnyRole(...FINANCIAL_WRITERS)
  deleteInvoice(@Param('id', ParseIntPipe) id: number, @Body({ schema: removeReason }) { reason }: RemoveReason, @CurrentUser() userId: string) {
    return this.crud.remove(INVOICES, userId, id, reason);
  }
}

