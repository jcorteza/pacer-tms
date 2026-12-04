import { Body, Controller, Get, Inject, Param, ParseIntPipe, Post, Query, UseGuards } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import { z } from 'zod';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { SessionGuard } from '../auth/session.guard.js';
import type { CrudConfig, SoftDeletable } from '../common/crud/crud.config.js';
import { crudSchemas, pageQuery } from '../common/crud/crud.schemas.js';
import { CrudService } from '../common/crud/crud.service.js';
import { statusChangeLog } from '../db/schema.js';
import { AUDIT_ACTIONS, AUDIT_ENTITY_TYPES } from '../status-change-log/status-change-log.service.js';

const STATUS_CHANGE_LOG: CrudConfig = {
  entityType: 'status-change-log',
  table: statusChangeLog as SoftDeletable,
  pageSize: 50,
  logsWrites: false,
};
// Who did it is always the signed-in user, never something the request says.
const { insert: createBody } = crudSchemas(STATUS_CHANGE_LOG.table, {
  serverSet: ['userId'],
  fields: {
    action: z.enum(AUDIT_ACTIONS),
    entityType: z.enum(AUDIT_ENTITY_TYPES),
    reason: z.string().trim().min(1).max(100).nullish(),
  },
});

/**
 * The audit trail: entries can be added and read, never changed or removed.
 * Every route needs a signed-in session, and each user's requests to a route are rate limited.
 */
@Controller('status-change-log')
@UseGuards(SessionGuard, ThrottlerGuard)
export class StatusChangeLogController {
  constructor(@Inject(CrudService) private readonly crud: CrudService) {}

  @Get()
  getStatusChangeLog(@Query({ schema: pageQuery }) query: { page: number }) {
    return this.crud.list(STATUS_CHANGE_LOG, query.page);
  }

  @Get(':id')
  getStatusChangeLogEntry(@Param('id', ParseIntPipe) id: number) {
    return this.crud.get(STATUS_CHANGE_LOG, id);
  }

  @Post()
  createStatusChangeLogEntry(
    @Body({ schema: createBody }) body: Record<string, unknown>,
    @CurrentUser() userId: string,
  ) {
    return this.crud.create(STATUS_CHANGE_LOG, userId, { ...body, userId });
  }
}
