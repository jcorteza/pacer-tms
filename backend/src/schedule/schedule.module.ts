import { Module } from '@nestjs/common';
import { SessionGuard } from '../auth/session.guard.js';
import { ScheduleController } from './schedule.controller.js';
import { ScheduleService } from './schedule.service.js';

@Module({ controllers: [ScheduleController], providers: [ScheduleService, SessionGuard] })
export class ScheduleModule {}
