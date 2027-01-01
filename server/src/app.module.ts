import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { TypeOrmModule } from '@nestjs/typeorm';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { AuthController } from './auth/auth.controller.js';
import { AuthGuard } from './auth/auth.guard.js';
import { TokenService } from './auth/token.service.js';
import { BrowserGateway } from './browser/browser.gateway.js';
import { config } from './config.js';
import { AgentService } from './files/agent.service.js';
import { FsContextService } from './files/context.service.js';
import { FilesController } from './files/files.controller.js';
import { TrashController } from './files/trash.controller.js';
import { SettingsController } from './settings/settings.controller.js';
import { SettingsService } from './settings/settings.service.js';
import { AccountsService } from './system/accounts.service.js';
import { TerminalGateway } from './terminal/terminal.gateway.js';
import { TerminalService } from './terminal/terminal.service.js';
import { User } from './users/user.entity.js';
import { UsersController } from './users/users.controller.js';
import { UsersService } from './users/users.service.js';
import { StreamGateway } from './stream/stream.gateway.js';

// база лежит в папке, закрытой для обычных пользователей сервера
const dbDir = join(config.dataDir, 'db');
mkdirSync(dbDir, { recursive: true, mode: 0o700 });

// Проект небольшой, поэтому модуль один. Код разложен по папкам по смыслу
@Module({
  imports: [
    TypeOrmModule.forRoot({
      type: 'better-sqlite3',
      database: join(dbDir, 'webos.sqlite'),
      entities: [User],
      synchronize: true, // при переходе на «боевую» базу замените на миграции
    }),
    TypeOrmModule.forFeature([User]),
    JwtModule.register({ secret: config.jwtSecret, signOptions: { expiresIn: config.jwtTtlSeconds } }),
  ],
  controllers: [
    AppController, AuthController, UsersController, FilesController, TrashController, SettingsController,
  ],
  providers: [
    AppService, TokenService, UsersService, AccountsService, AgentService, FsContextService, SettingsService,
    TerminalService, TerminalGateway, BrowserGateway, StreamGateway,
    { provide: APP_GUARD, useClass: AuthGuard },
  ],
})
export class AppModule {}
