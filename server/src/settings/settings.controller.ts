import { BadRequestException, Body, Controller, Get, Put } from '@nestjs/common';

import { CurrentUser } from '../auth/decorators.js';
import type { User } from '../users/user.entity.js';
import { SETTINGS_LIMIT, SettingsService } from './settings.service.js';

@Controller('settings')
export class SettingsController {
  constructor(private readonly settings: SettingsService) {}

  @Get()
  get(@CurrentUser() user: User) {
    return this.settings.read(user);
  }

  @Put()
  async put(@CurrentUser() user: User, @Body() body: unknown) {
    const isObject = typeof body === 'object' && body !== null && !Array.isArray(body);
    if (!isObject || Buffer.byteLength(JSON.stringify(body)) > SETTINGS_LIMIT) {
      throw new BadRequestException('Ожидается JSON-объект до 256 КБ');
    }
    await this.settings.write(user, body);
    return body;
  }
}
