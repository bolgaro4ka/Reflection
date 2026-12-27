import { HttpException, HttpStatus, Injectable, InternalServerErrorException, Logger } from '@nestjs/common';
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import type { Readable } from 'node:stream';

/** Код помощника читается один раз: пользователю не нужен доступ к папке сервера */
const AGENT_SOURCE = readFileSync(new URL('./fs-agent.cjs', import.meta.url), 'utf8');

export const SYSTEM_DIRS = ['.config', '.bin', 'desktop', 'home', 'downloads', 'videos', 'docs', 'images', 'music'];

/** От чьего имени и в какой папке выполнять операцию */
export interface FsContext {
  home: string;
  root: string;
  uid?: number;
  gid?: number;
}

const STATUS: Record<string, number> = {
  ENOENT: HttpStatus.NOT_FOUND,
  EEXIST: HttpStatus.CONFLICT,
  ENOTEMPTY: HttpStatus.CONFLICT,
  ECONFLICT: HttpStatus.CONFLICT,
  EACCES: HttpStatus.FORBIDDEN,
  EPERM: HttpStatus.FORBIDDEN,
  ENOTDIR: HttpStatus.BAD_REQUEST,
  EISDIR: HttpStatus.BAD_REQUEST,
  EINVAL: HttpStatus.BAD_REQUEST,
  ENAMETOOLONG: HttpStatus.BAD_REQUEST,
  ELOOP: HttpStatus.BAD_REQUEST,
  EFBIG: HttpStatus.PAYLOAD_TOO_LARGE,
  EBINARY: HttpStatus.UNSUPPORTED_MEDIA_TYPE,
  ENOSPC: HttpStatus.INSUFFICIENT_STORAGE,
};

@Injectable()
export class AgentService {
  private readonly logger = new Logger(AgentService.name);

  spawn(context: FsContext, op: string, params: object = {}) {
    const request = { ...params, op, home: context.home, root: context.root, systemDirs: SYSTEM_DIRS };
    return spawn(process.execPath, ['-e', AGENT_SOURCE], {
      // при заданном uid Node сбрасывает и дополнительные группы root
      uid: context.uid,
      gid: context.gid,
      cwd: '/',
      // окружение сервера (секреты) помощнику не передаётся
      env: { FS_REQUEST: JSON.stringify(request) },
    });
  }

  /** Операция с JSON-результатом. input попадает в stdin помощника */
  run<T = { ok: true }>(context: FsContext, op: string, params: object = {}, input?: Readable | string): Promise<T> {
    return new Promise((resolve, reject) => {
      const child = this.spawn(context, op, params);
      const out: Buffer[] = [];
      const err: Buffer[] = [];

      child.stdout.on('data', (chunk: Buffer) => out.push(chunk));
      child.stderr.on('data', (chunk: Buffer) => err.push(chunk));
      // помощник мог завершиться с ошибкой, не дочитав данные
      child.stdin.on('error', () => undefined);
      child.on('error', reject);
      child.on('close', (code) => {
        if (code === 0) resolve(JSON.parse(Buffer.concat(out).toString()) as T);
        else reject(this.toHttpError(Buffer.concat(err).toString()));
      });

      if (input === undefined || typeof input === 'string') child.stdin.end(input);
      else {
        input.pipe(child.stdin);
        // клиент оборвал загрузку: закрываем stdin, помощник увидит неполный файл
        input.on('close', () => child.stdin.end());
      }
    });
  }

  private toHttpError(stderr: string) {
    try {
      const { code, message } = JSON.parse(stderr) as { code: string; message: string };
      const status = STATUS[code];
      if (status) return new HttpException({ statusCode: status, code, message }, status);
    } catch {
      // это не наш JSON: упал сам node
    }
    this.logger.error(stderr);
    return new InternalServerErrorException('Не удалось выполнить файловую операцию');
  }
}
