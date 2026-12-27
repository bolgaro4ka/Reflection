import { Body, Controller, Delete, Get, HttpCode, Param, ParseIntPipe, Patch, Post } from '@nestjs/common';

import { CurrentUser, Roles } from '../auth/decorators.js';
import type { User } from './user.entity.js';
import { CreateUserDto, PasswordDto } from './users.dto.js';
import { UsersService } from './users.service.js';

@Roles('admin')
@Controller('users')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get()
  list() {
    return this.users.list();
  }

  @Post()
  create(@Body() dto: CreateUserDto) {
    return this.users.create(dto);
  }

  @Patch(':id/password')
  @HttpCode(204)
  async password(@Param('id', ParseIntPipe) id: number, @Body() { password }: PasswordDto) {
    await this.users.setPassword(id, password);
  }

  @Delete(':id')
  @HttpCode(204)
  async remove(@Param('id', ParseIntPipe) id: number, @CurrentUser() actor: User) {
    await this.users.remove(id, actor.id);
  }
}
