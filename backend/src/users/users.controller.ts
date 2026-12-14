import { Body, Controller, ForbiddenException, Get, HttpCode, Inject, Param, ParseUUIDPipe, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { PASSWORD_LIMIT } from '../auth/rate-limits.js';
import { RequireAnyRole } from '../auth/roles.guard.js';
import { SessionGuard } from '../auth/session.guard.js';
import { MANAGEMENT_ROLES, type Role } from './roles.js';
import { changePasswordBody, listUsersQuery, settingsBody } from './users.schemas.js';
import { UsersService } from './users.service.js';

/** Password and settings are personal: nobody changes another user's, whether or not that user exists. */
function ownAccountOnly(id: string, signedInUserId: string) {
  if (id !== signedInUserId) throw new ForbiddenException('You can only change your own account');
}

/**
 * Every route needs a signed-in session. Accounts and roles can't be created or edited here.
 * Listing people is for the management roles; password and settings are personal.
 * Each user's requests to a route are rate limited; the password route is held to a much stricter limit.
 */
@Controller('users')
@UseGuards(SessionGuard, ThrottlerGuard)
export class UsersController {
  constructor(@Inject(UsersService) private readonly users: UsersService) {}

  @Get()
  @RequireAnyRole(...MANAGEMENT_ROLES)
  list(@Query({ schema: listUsersQuery }) query: { page: number; role?: Role }) {
    return this.users.list(query.page, query.role);
  }

  @Post(':id/password')
  @Throttle(PASSWORD_LIMIT)
  @HttpCode(204)
  changePassword(
    @Param('id', ParseUUIDPipe) id: string,
    @Body({ schema: changePasswordBody }) body: { currentPassword: string; newPassword: string },
    @CurrentUser() userId: string,
  ) {
    ownAccountOnly(id, userId);
    return this.users.changePassword(id, body.currentPassword, body.newPassword);
  }

  @Patch(':id/settings')
  settings(
    @Param('id', ParseUUIDPipe) id: string,
    @Body({ schema: settingsBody }) body: Record<string, unknown>,
    @CurrentUser() userId: string,
  ) {
    ownAccountOnly(id, userId);
    return this.users.mergeSettings(id, body);
  }
}
