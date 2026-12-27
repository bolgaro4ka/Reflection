import { ForbiddenException, Injectable } from '@nestjs/common';

import { AccountsService } from '../system/accounts.service.js';
import { config } from '../config.js';
import type { User } from '../users/user.entity.js';
import type { FsContext } from './agent.service.js';

export type Scope = 'home' | 'system';

/** Единственное место, где решается, куда и от чьего имени пускать пользователя */
@Injectable()
export class FsContextService {
  constructor(private readonly accounts: AccountsService) {}

  for(user: User, scope: Scope = 'home'): FsContext {
    if (scope === 'system' && user.role !== 'admin') {
      throw new ForbiddenException('Вся файловая система доступна только администратору');
    }
    const home = this.accounts.homeOf(user.username);
    const root = scope === 'system' ? '/' : home;
    if (user.role === 'admin' || config.isolation !== 'linux') return { home, root };

    if (!user.uid || !user.gid) throw new ForbiddenException('Для пользователя не создан Linux-аккаунт');
    return { home, root, uid: user.uid, gid: user.gid };
  }
}
