import { Controller, Get, Inject, Param, ParseIntPipe, Query, UseGuards } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { RequireAnyRole } from '../auth/roles.guard.js';
import { SessionGuard } from '../auth/session.guard.js';
import { SCHEDULE_ROLES } from '../users/roles.js';
import { weekQuery } from './schedule.schemas.js';
import { ScheduleService } from './schedule.service.js';

/** Weekly warehouse schedules. Operations sees every site; a warehouse manager sees the sites they manage. */
@Controller('schedule/warehouses')
@UseGuards(SessionGuard, ThrottlerGuard)
export class ScheduleController {
  constructor(@Inject(ScheduleService) private readonly schedule: ScheduleService) {}

  @Get()
  @RequireAnyRole(...SCHEDULE_ROLES)
  warehouses(@CurrentUser() userId: string) {
    return this.schedule.warehouses(userId);
  }

  @Get(':id')
  @RequireAnyRole(...SCHEDULE_ROLES)
  week(@CurrentUser() userId: string, @Param('id', ParseIntPipe) id: number, @Query({ schema: weekQuery }) query: { week: string }) {
    return this.schedule.week(userId, id, query.week);
  }
}
