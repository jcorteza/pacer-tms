import { Controller, Get, Inject, Query, UseGuards } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { RequireAnyRole } from '../auth/roles.guard.js';
import { SessionGuard } from '../auth/session.guard.js';
import { pageQuery } from '../common/crud/crud.schemas.js';
import { TEAM_ROLES } from './roles.js';
import { TeamService } from './team.service.js';

/** The signed-in manager's own direct reports. */
@Controller('team')
@UseGuards(SessionGuard, ThrottlerGuard)
export class TeamController {
  constructor(@Inject(TeamService) private readonly team: TeamService) {}

  @Get()
  @RequireAnyRole(...TEAM_ROLES)
  list(@CurrentUser() userId: string, @Query({ schema: pageQuery }) query: { page: number }) {
    return this.team.listReportees(userId, query.page);
  }
}
