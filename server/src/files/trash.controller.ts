import { Controller, Delete, Get, Param, Post } from '@nestjs/common';

import { CurrentUser } from '../auth/decorators.js';
import type { User } from '../users/user.entity.js';
import { AgentService } from './agent.service.js';
import { FsContextService } from './context.service.js';

@Controller('trash')
export class TrashController {
  constructor(
    private readonly agent: AgentService,
    private readonly contexts: FsContextService,
  ) {}

  @Get()
  list(@CurrentUser() user: User) {
    return this.run(user, 'trashList');
  }

  @Post(':id/restore')
  restore(@CurrentUser() user: User, @Param('id') id: string) {
    return this.run(user, 'trashRestore', id);
  }

  @Delete(':id')
  remove(@CurrentUser() user: User, @Param('id') id: string) {
    return this.run(user, 'trashDelete', id);
  }

  @Delete()
  empty(@CurrentUser() user: User) {
    return this.run(user, 'trashDelete');
  }

  // администратор может восстанавливать и файлы, удалённые вне своей папки
  private run(user: User, op: string, id?: string) {
    return this.agent.run(this.contexts.for(user, user.role === 'admin' ? 'system' : 'home'), op, { id });
  }
}
