import {
  BadRequestException,
  Injectable,
  NotFoundException,
  OnModuleDestroy,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { join, posix } from 'node:path';
import type { IPty } from 'node-pty';

import { config } from '../config.js';
import { AccountsService } from '../system/accounts.service.js';
import type { User } from '../users/user.entity.js';
import { buildLaunch } from './launch.js';

import { existsSync } from 'node:fs';
import { platform } from 'node:os';

// node-pty — CommonJS-модуль с нативной частью
const pty = createRequire(import.meta.url)(
  'node-pty',
) as typeof import('node-pty');

/** Сколько вывода хранится для повторного подключения */
const HISTORY = 200_000;
/** Управление потоком: сколько символов может быть не подтверждено клиентом */
const HIGH_WATER = 500_000;
const LOW_WATER = 100_000;

export interface Client {
  output(id: string, data: string): void;
  exit(id: string, exitCode: number): void;
}

interface Session {
  id: string;
  userId: number;
  pty: IPty;
  history: string;
  client: Client | null;
  pending: number;
  paused: boolean;
  expiry?: NodeJS.Timeout;
}

const size = (value: unknown, fallback: number) =>
  Number.isInteger(value)
    ? Math.min(1000, Math.max(2, value as number))
    : fallback;

/**
 * Живые терминалы. Сессия не привязана к соединению: после перезагрузки
 * страницы к ней можно подключиться снова, программы продолжают работать.
 */
@Injectable()
export class TerminalService implements OnModuleDestroy {
  private readonly sessions = new Map<string, Session>();

  constructor(private readonly accounts: AccountsService) {}

  create(
    user: User,
    client: Client,
    options: { cols?: unknown; rows?: unknown; cwd?: unknown },
  ) {
    const isAdmin = user.role === 'admin';
    // без Linux-изоляции терминал обычного пользователя = полный доступ к серверу
    if (!isAdmin && (config.isolation !== 'linux' || !user.uid || !user.gid)) {
      throw new BadRequestException(
        'Терминал пользователя доступен только при ISOLATION=linux',
      );
    }
    if (this.list(user.id).length >= config.terminal.maxSessions) {
      throw new BadRequestException('Открыто слишком много терминалов');
    }

    const home = this.accounts.homeOf(user.username);
    const cwd =
      typeof options.cwd === 'string'
        ? join(home, posix.normalize('/' + options.cwd))
        : home;

    if (!existsSync(home)) {
      throw new BadRequestException(
        `Домашний каталог пользователя не существует: ${home}`,
      );
    }
    if (!existsSync(cwd)) {
      throw new BadRequestException(
        `Рабочая директория терминала не существует: ${cwd}`,
      );
    }

    const launch = buildLaunch({
      username: user.username,
      home,
      cwd,
      shell: config.terminal.shell,
      account: isAdmin ? undefined : { uid: user.uid!, gid: user.gid! },
      sandbox: config.terminal.sandbox,
      maxProcesses: config.terminal.maxProcesses,
    });

    // На Linux проверяем file напрямую, на Windows это уже сделано в buildWindowsLaunch.
    if (platform() !== 'win32' && !existsSync(launch.file)) {
      throw new BadRequestException(
        `Исполняемый файл терминала не найден: ${launch.file}. Проверьте config.terminal.shell.`,
      );
    }

    const term = pty.spawn(launch.file, launch.args, {
      name: 'xterm-256color',
      cols: size(options.cols, 80),
      rows: size(options.rows, 24),
      cwd: launch.cwd,
      env: launch.env,
    });

    const session: Session = {
      id: randomUUID(),
      userId: user.id,
      pty: term,
      history: '',
      client,
      pending: 0,
      paused: false,
    };
    this.sessions.set(session.id, session);

    term.onData((data) => {
      session.history = (session.history + data).slice(-HISTORY);
      if (!session.client) return;
      session.client.output(session.id, data);
      session.pending += data.length;
      // клиент не успевает: приостанавливаем программу, а не копим память
      if (!session.paused && session.pending > HIGH_WATER) {
        session.paused = true;
        term.pause();
      }
    });
    term.onExit(({ exitCode }) => {
      clearTimeout(session.expiry);
      this.sessions.delete(session.id);
      session.client?.exit(session.id, exitCode);
    });

    return session.id;
  }

  list(userId: number) {
    return [...this.sessions.values()]
      .filter((s) => s.userId === userId)
      .map((s) => ({ id: s.id }));
  }

  attach(userId: number, id: unknown, client: Client) {
    const session = this.get(userId, id);
    this.release(session);
    clearTimeout(session.expiry);
    session.client = client;
    return session.history;
  }

  write(userId: number, id: unknown, data: unknown) {
    if (typeof data === 'string') this.get(userId, id).pty.write(data);
  }

  resize(userId: number, id: unknown, cols: unknown, rows: unknown) {
    // htop, vim и другие получают SIGWINCH и перерисовываются
    this.get(userId, id).pty.resize(size(cols, 80), size(rows, 24));
  }

  ack(userId: number, id: unknown, chars: unknown) {
    const session = this.get(userId, id);
    session.pending = Math.max(0, session.pending - (Number(chars) || 0));
    if (session.paused && session.pending < LOW_WATER) {
      session.paused = false;
      session.pty.resume();
    }
  }

  kill(userId: number, id: unknown) {
    this.hangup(this.get(userId, id));
  }

  killAll(userId?: number) {
    for (const session of this.sessions.values()) {
      if (userId === undefined || session.userId === userId)
        this.hangup(session);
    }
  }

  /** Соединение закрылось: сессии живут ещё некоторое время */
  detach(client: Client) {
    for (const session of this.sessions.values()) {
      if (session.client !== client) continue;
      this.release(session);
      session.client = null;
      session.expiry = setTimeout(
        () => this.hangup(session),
        config.terminal.detachedTtlMs,
      );
    }
  }

  onModuleDestroy() {
    this.killAll();
  }

  private release(session: Session) {
    session.pending = 0;
    if (session.paused) session.pty.resume();
    session.paused = false;
  }

  private hangup(session: Session) {
    try {
      session.pty.kill('SIGHUP');
    } catch {
      this.sessions.delete(session.id);
    }
  }

  private get(userId: number, id: unknown) {
    const session = this.sessions.get(String(id));
    // чужая сессия неотличима от несуществующей
    if (!session || session.userId !== userId)
      throw new NotFoundException('Сессия не найдена');
    return session;
  }
}
