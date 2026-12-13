import {
  Body,
  Controller,
  Get,
  Inject,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { RequireAnyRole } from '../auth/roles.guard.js';
import { SessionGuard } from '../auth/session.guard.js';
import { TTL } from '../common/cache/policy.js';
import type { CrudConfig, SoftDeletable } from '../common/crud/crud.config.js';
import { crudSchemas, pageQuery } from '../common/crud/crud.schemas.js';
import { CrudService } from '../common/crud/crud.service.js';
import { carriers } from '../db/schema.js';
import { CARRIER_WRITERS } from '../users/roles.js';
import { CarrierShipmentsService } from './carrier-shipments.service.js';
import { carrierFields } from './carriers.schemas.js';

const CARRIERS: CrudConfig = {
  entityType: 'carrier',
  table: carriers as SoftDeletable,
  pageSize: 20,
  cached: true,
  ttlMs: TTL.carriers,
  // Documents show the carrier's name.
  alsoClears: ['document', 'shipment', 'carrier-invoice'],
};
const { insert: createBody, update: updateBody } = crudSchemas(CARRIERS.table, { fields: carrierFields });

/**
 * Every route needs a signed-in session, and each user's requests to a route are rate limited. Reading is open
 * to any of them, as other pages list carriers; carriers are never deleted.
 */
@Controller('carriers')
@UseGuards(SessionGuard, ThrottlerGuard)
export class CarriersController {
  constructor(
    @Inject(CrudService) private readonly crud: CrudService,
    @Inject(CarrierShipmentsService) private readonly shipments: CarrierShipmentsService,
  ) {}

  @Get()
  async getCarriers(@Query({ schema: pageQuery }) query: { page: number }) {
    const page = await this.crud.list(CARRIERS, query.page);
    return { ...page, data: await this.shipments.addShipmentFigures(page.data as { id: number }[]) };
  }

  @Get(':id')
  async getCarrier(@Param('id', ParseIntPipe) id: number) {
    const [carrier] = await this.shipments.addShipmentFigures([(await this.crud.get(CARRIERS, id)) as { id: number }]);
    return carrier;
  }

  @Post()
  @RequireAnyRole(...CARRIER_WRITERS)
  createCarrier(@Body({ schema: createBody }) body: Record<string, unknown>, @CurrentUser() userId: string) {
    return this.crud.create(CARRIERS, userId, body);
  }

  @Patch(':id')
  @RequireAnyRole(...CARRIER_WRITERS)
  updateCarrier(
    @Param('id', ParseIntPipe) id: number,
    @Body({ schema: updateBody }) body: Record<string, unknown>,
    @CurrentUser() userId: string,
  ) {
    return this.crud.update(CARRIERS, userId, id, body);
  }
}
