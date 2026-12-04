import { Module } from '@nestjs/common';
import { SessionGuard } from '../auth/session.guard.js';
import { StatusChangeLogService } from '../status-change-log/status-change-log.service.js';
import { ScheduleController } from './schedule.controller.js';
import { ScheduleService } from './schedule.service.js';

@Module({ controllers: [ScheduleController], providers: [ScheduleService, StatusChangeLogService, SessionGuard] })
export class ScheduleModule {}
