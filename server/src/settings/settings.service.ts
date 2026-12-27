import { HttpException, Injectable } from '@nestjs/common';

import { AgentService } from '../files/agent.service.js';
import { FsContextService } from '../files/context.service.js';
import type { User } from '../users/user.entity.js';

const PATH = '/.config/settings.json';
export const SETTINGS_LIMIT = 256 * 1024;

export const DEFAULT_SETTINGS = {
  version: 1,
  theme: 'dark',
  wallpaper: null as string | null,
  // те же поля, что в сторе sound на фронте
  sound: {
    soundLevels: { common: 0.5, music: 0.5, effects: 0.5 },
    equalizerLevels: { '1000': 0, '2000': 0, '4000': 0, '8000': 0 },
  },
  taskbar: { pinned: [] as string[] },
};

/** Настройки лежат в .config/settings.json домашней папки */
@Injectable()
export class SettingsService {
  constructor(
    private readonly agent: AgentService,
    private readonly contexts: FsContextService,
  ) {}

  /** Испорченный или отсутствующий файл не должен мешать войти в систему */
  async read(user: User): Promise<Record<string, unknown>> {
    try {
      const { content } = await this.agent.run<{ content: string }>(this.contexts.for(user), 'readText', {
        path: PATH,
        limit: SETTINGS_LIMIT,
      });
      return { ...DEFAULT_SETTINGS, ...JSON.parse(content) };
    } catch (error) {
      if (error instanceof SyntaxError || error instanceof HttpException) return { ...DEFAULT_SETTINGS };
      throw error;
    }
  }

  async write(user: User, settings: object) {
    const context = this.contexts.for(user);
    // пользователь мог удалить папку из терминала
    await this.agent.run(context, 'mkdir', { path: '/.config' }).catch(() => undefined);
    await this.agent.run(context, 'write', { path: PATH }, JSON.stringify(settings, null, 2));
  }
}
