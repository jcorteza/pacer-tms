import { Module } from '@nestjs/common';
import { SessionGuard } from '../auth/session.guard.js';
import { TeamController } from './team.controller.js';
import { TeamService } from './team.service.js';
import { UsersController } from './users.controller.js';
import { UsersService } from './users.service.js';

@Module({ controllers: [UsersController, TeamController], providers: [UsersService, TeamService, SessionGuard] })
export class UsersModule {}
