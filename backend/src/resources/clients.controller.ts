import {
  Body,
  Controller,
  Get,
  Inject,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { RequireAnyRole } from '../auth/roles.guard.js';
import { SessionGuard } from '../auth/session.guard.js';
import type { CrudConfig, SoftDeletable } from '../common/crud/crud.config.js';
import { crudSchemas, pageQuery } from '../common/crud/crud.schemas.js';
import { CrudService } from '../common/crud/crud.service.js';
import { clients } from '../db/schema.js';
import { CLIENT_ROLES, CLIENT_WRITERS } from '../users/roles.js';
import { ClientActivityService } from './client-activity.service.js';
import { clientFields } from './clients.schemas.js';

const CLIENTS: CrudConfig = {
  entityType: 'client',
  table: clients as SoftDeletable,
  pageSize: 20,
  cached: true,
  // Orders and documents show the client's name.
  alsoClears: ['order', 'document', 'shipment', 'invoice'],
};
const { insert: createBody, update: updateBody } = crudSchemas(CLIENTS.table, { fields: clientFields });

/**
 * Every route needs a signed-in session, and each user's requests to a route are rate limited. Reading is open
 * to any of them, as other pages list clients; clients are never deleted.
 */
@Controller('clients')
@UseGuards(SessionGuard, ThrottlerGuard)
export class ClientsController {
  constructor(
    @Inject(CrudService) private readonly crud: CrudService,
    @Inject(ClientActivityService) private readonly activity: ClientActivityService,
  ) {}

  @Get()
  getClients(@Query({ schema: pageQuery }) query: { page: number }) {
    return this.crud.list(CLIENTS, query.page);
  }

  @Get(':id')
  getClient(@Param('id', ParseUUIDPipe) id: string) {
    return this.crud.get(CLIENTS, id);
  }

  @Get(':id/activity')
  @RequireAnyRole(...CLIENT_ROLES)
  async getActivity(@Param('id', ParseUUIDPipe) id: string) {
    await this.crud.get(CLIENTS, id); // 404 for a client that isn't there
    return this.activity.summarizeActivity(id);
  }

  @Post()
  @RequireAnyRole(...CLIENT_WRITERS)
  createClient(@Body({ schema: createBody }) body: Record<string, unknown>, @CurrentUser() userId: string) {
    return this.crud.create(CLIENTS, userId, body);
  }

  @Patch(':id')
  @RequireAnyRole(...CLIENT_WRITERS)
  updateClient(
    @Param('id', ParseUUIDPipe) id: string,
    @Body({ schema: updateBody }) body: Record<string, unknown>,
    @CurrentUser() userId: string,
  ) {
    return this.crud.update(CLIENTS, userId, id, body);
  }
}
