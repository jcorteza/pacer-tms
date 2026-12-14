import { Controller, Get, Inject, UseGuards } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { SessionGuard } from '../auth/session.guard.js';
import { AlertsService } from './alerts.service.js';

/** Every route needs a signed-in session, and each user's requests to a route are rate limited. */
@Controller('alerts')
@UseGuards(SessionGuard, ThrottlerGuard)
export class AlertsController {
  constructor(@Inject(AlertsService) private readonly alerts: AlertsService) {}

  @Get()
  getAlerts(@CurrentUser() userId: string) {
    return this.alerts.forUser(userId);
  }
}
