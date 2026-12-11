import { Body, Controller, Delete, Get, HttpCode, Inject, Param, ParseIntPipe, Patch, Post, Put, Query, UseGuards } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { RequireAnyRole } from '../auth/roles.guard.js';
import { SessionGuard } from '../auth/session.guard.js';
import { CrudService } from '../common/crud/crud.service.js';
import { type RemoveReason, removeReason } from '../common/crud/remove-reason.js';
import { SHIPMENT_PLANNERS } from '../users/roles.js';
import {
  type NewShipment,
  type RouteStops,
  type ShipmentChanges,
  type ShipmentCountsQuery,
  type ShipmentListQuery,
  type ShipmentPlan,
  newShipment,
  routeStops,
  shipmentChanges,
  shipmentCountsQuery,
  shipmentListQuery,
  shipmentPlan,
} from './shipments.schemas.js';
import { SHIPMENTS, ShipmentsService } from './shipments.service.js';

/**
 * Every route needs a signed-in session, and each user's requests to a route are rate limited. Anyone may read
 * shipments. Planners add them, set their routes and delete them (with a reason); a change is checked by
 * what it changes, since accounting links carrier invoices and planners do the rest.
 */
@Controller('shipments')
@UseGuards(SessionGuard, ThrottlerGuard)
export class ShipmentsController {
  constructor(
    @Inject(CrudService) private readonly crud: CrudService,
    @Inject(ShipmentsService) private readonly shipments: ShipmentsService,
  ) {}

  @Get()
  getShipments(@Query({ schema: shipmentListQuery }) query: ShipmentListQuery) {
    return this.shipments.list(query);
  }

  // The fixed paths come before ':id', which would take them for one.
  @Get('counts')
  getCounts(@Query({ schema: shipmentCountsQuery }) query: ShipmentCountsQuery) {
    return this.shipments.counts(query);
  }

  @Get('unplanned')
  getUnplanned() {
    return this.shipments.unplanned();
  }

  @Get(':id')
  getShipment(@Param('id', ParseIntPipe) id: number) {
    return this.shipments.get(id);
  }

  @Post('plan')
  @RequireAnyRole(...SHIPMENT_PLANNERS)
  planShipments(@Body({ schema: shipmentPlan }) plan: ShipmentPlan, @CurrentUser() userId: string) {
    return this.shipments.plan(userId, plan);
  }

  @Post()
  @RequireAnyRole(...SHIPMENT_PLANNERS)
  createShipment(@Body({ schema: newShipment }) shipment: NewShipment, @CurrentUser() userId: string) {
    return this.shipments.createOne(userId, shipment);
  }

  @Patch(':id')
  updateShipment(
    @Param('id', ParseIntPipe) id: number,
    @Body({ schema: shipmentChanges }) changes: ShipmentChanges,
    @CurrentUser() userId: string,
  ) {
    return this.shipments.update(userId, id, changes);
  }

  @Put(':id/stops')
  @RequireAnyRole(...SHIPMENT_PLANNERS)
  setStops(@Param('id', ParseIntPipe) id: number, @Body({ schema: routeStops }) stops: RouteStops, @CurrentUser() userId: string) {
    return this.shipments.setStops(userId, id, stops);
  }

  @Delete(':id')
  @HttpCode(204)
  @RequireAnyRole(...SHIPMENT_PLANNERS)
  deleteShipment(
    @Param('id', ParseIntPipe) id: number,
    @Body({ schema: removeReason }) { reason }: RemoveReason,
    @CurrentUser() userId: string,
  ) {
    return this.crud.remove(SHIPMENTS, userId, id, reason);
  }
}
