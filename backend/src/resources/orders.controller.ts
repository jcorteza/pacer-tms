import { Body, Controller, Delete, Get, HttpCode, Inject, Param, ParseIntPipe, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { RequireAnyRole } from '../auth/roles.guard.js';
import { SessionGuard } from '../auth/session.guard.js';
import type { CrudConfig, SoftDeletable } from '../common/crud/crud.config.js';
import { CrudService } from '../common/crud/crud.service.js';
import { type RemoveReason, removeReason } from '../common/crud/remove-reason.js';
import { orders } from '../db/schema.js';
import { ORDER_READERS, ORDER_ROLES } from '../users/roles.js';
import { type NewOrder, type OrderChanges, type OrderListQuery, newOrder, orderChanges, orderListQuery } from './orders.schemas.js';
import { OrdersService, PAGE_SIZE } from './orders.service.js';

// The service caches the lists itself, since an order's status and shipments must always be current.
const ORDERS: CrudConfig = { entityType: 'order', table: orders as SoftDeletable, pageSize: PAGE_SIZE };

/**
 * Every route needs a signed-in session, and each user's requests to a route are rate limited. Only the roles
 * that handle orders may add or change them, Accounting may also read them, and a delete says why.
 */
@Controller('orders')
// Decorators apply from the bottom up: the session check has to come before the role check.
@RequireAnyRole(...ORDER_READERS)
@UseGuards(SessionGuard, ThrottlerGuard)
export class OrdersController {
  constructor(
    @Inject(CrudService) private readonly crud: CrudService,
    @Inject(OrdersService) private readonly orders: OrdersService,
  ) {}

  @Get()
  getOrders(@Query({ schema: orderListQuery }) query: OrderListQuery) {
    return this.orders.listOrders(query);
  }

  // Before ':id', which would take "attention" for one.
  @Get('attention')
  getOrdersNeedingAttention() {
    return this.orders.listNeedingAttention();
  }

  @Get(':id')
  getOrder(@Param('id', ParseIntPipe) id: number) {
    return this.orders.getOrder(id);
  }

  @Post()
  @RequireAnyRole(...ORDER_ROLES)
  createOrder(@Body({ schema: newOrder }) order: NewOrder, @CurrentUser() userId: string) {
    return this.orders.createOrder(userId, order);
  }

  @Patch(':id')
  @RequireAnyRole(...ORDER_ROLES)
  async updateOrder(
    @Param('id', ParseIntPipe) id: number,
    @Body({ schema: orderChanges }) { reason, ...changes }: OrderChanges,
    @CurrentUser() userId: string,
  ) {
    // Checked first, so a refused edit changes nothing at all.
    if ('estimatedDeliveryAt' in changes) await this.orders.requireMayEstimate(userId);
    await this.crud.update(ORDERS, userId, id, await this.orders.applyStatusChange(id, changes, reason), reason);
    return this.orders.getOrder(id);
  }

  @Delete(':id')
  @RequireAnyRole(...ORDER_ROLES)
  @HttpCode(204)
  deleteOrder(
    @Param('id', ParseIntPipe) id: number,
    @Body({ schema: removeReason }) { reason }: RemoveReason,
    @CurrentUser() userId: string,
  ) {
    return this.crud.remove(ORDERS, userId, id, reason);
  }
}
