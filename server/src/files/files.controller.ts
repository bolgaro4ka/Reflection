import {
  BadRequestException, Body, Controller, Delete, Get, HttpCode, HttpException, Patch, Post, Put, Query, Req, Res,
  UnsupportedMediaTypeException,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { posix } from 'node:path';
import { pipeline } from 'node:stream/promises';

import { CurrentUser, Public } from '../auth/decorators.js';
import { TokenService } from '../auth/token.service.js';
import { config } from '../config.js';
import type { User } from '../users/user.entity.js';
import { AgentService } from './agent.service.js';
import { FsContextService, type Scope } from './context.service.js';
import { MoveDto, PathDto, RemoveDto, UploadDto, WriteDto } from './files.dto.js';

const TEXT_LIMIT = 5 * 1024 * 1024;
const TICKET_TTL = 3600;

/** Только эти типы открываются в браузере. HTML и SVG нельзя: это XSS с доступом к токену */
const INLINE: Record<string, string> = {
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp',
  '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.flac': 'audio/flac', '.m4a': 'audio/mp4',
  '.mp4': 'video/mp4', '.webm': 'video/webm', '.pdf': 'application/pdf',
};

@Controller('files')
export class FilesController {
  constructor(
    private readonly agent: AgentService,
    private readonly contexts: FsContextService,
    private readonly tokens: TokenService,
  ) {}

  @Get()
  list(@CurrentUser() user: User, @Query() { path, scope }: PathDto) {
    return this.agent.run(this.contexts.for(user, scope), 'list', { path });
  }

  @Get('stat')
  stat(@CurrentUser() user: User, @Query() { path, scope }: PathDto) {
    return this.agent.run(this.contexts.for(user, scope), 'stat', { path });
  }

  @Post('folder')
  folder(@CurrentUser() user: User, @Body() { path, scope }: PathDto) {
    return this.agent.run(this.contexts.for(user, scope), 'mkdir', { path });
  }

  @Post('file')
  file(@CurrentUser() user: User, @Body() { path, scope }: PathDto) {
    return this.agent.run(this.contexts.for(user, scope), 'create', { path });
  }

  @Get('content')
  read(@CurrentUser() user: User, @Query() { path, scope }: PathDto) {
    return this.agent.run(this.contexts.for(user, scope), 'readText', { path, limit: TEXT_LIMIT });
  }

  @Put('content')
  write(@CurrentUser() user: User, @Body() { path, scope, content, expectedMtime }: WriteDto) {
    return this.agent.run(this.contexts.for(user, scope), 'write', { path, expectedMtime }, content);
  }

  /** Переименование и перемещение */
  @Patch('rename')
  rename(@CurrentUser() user: User, @Body() { path, to, scope }: MoveDto) {
    return this.agent.run(this.contexts.for(user, scope), 'rename', { path, to });
  }

  @Post('copy')
  copy(@CurrentUser() user: User, @Body() { path, to, scope }: MoveDto) {
    return this.agent.run(this.contexts.for(user, scope), 'copy', { path, to });
  }

  /** По умолчанию в корзину */
  @Delete()
  remove(@CurrentUser() user: User, @Query() { path, scope, permanent }: RemoveDto) {
    const context = this.contexts.for(user, scope);
    return this.agent.run(context, 'remove', { path, permanent: permanent === 'true' });
  }

  /** Тело запроса — сам файл. Пишется потоком, без загрузки в память */
  @Put('upload')
  async upload(@CurrentUser() user: User, @Query() { path, scope, overwrite }: UploadDto, @Req() req: Request) {
    if (!req.is('application/octet-stream')) {
      throw new UnsupportedMediaTypeException('Нужен Content-Type: application/octet-stream');
    }
    const size = Number(req.headers['content-length']);
    if (!Number.isInteger(size) || req.headers['content-length'] === undefined) {
      throw new HttpException('Нужен заголовок Content-Length', 411);
    }
    if (size > config.maxUploadBytes) throw new HttpException('Файл слишком большой', 413);

    try {
      return await this.agent.run(
        this.contexts.for(user, scope), 'put', { path, size, overwrite: overwrite === 'true' }, req,
      );
    } finally {
      req.resume(); // дочитываем остаток, если помощник завершился раньше
    }
  }

  /**
   * Ссылка на файл для <a>, <img>, <video>: они не умеют слать заголовок Authorization.
   * Возвращает короткоживущий токен, годный только для этого файла.
   */
  @Post('ticket')
  @HttpCode(200)
  async ticket(@CurrentUser() user: User, @Body() { path, scope = 'home' }: PathDto) {
    await this.agent.run(this.contexts.for(user, scope), 'stat', { path });
    const ticket = await this.tokens.sign(user, 'download', { path, scope }, TICKET_TTL);
    return { url: `/api/files/download?ticket=${ticket}` };
  }

  @Public()
  @Get('download')
  async download(
    @Query('ticket') ticket: string,
    @Query('inline') inline: string,
    @Req() req: Request,
    @Res() res: Response,
  ) {
    const { user, claims } = await this.tokens.verify<{ path: string; scope: Scope }>(ticket ?? '', 'download');
    const context = this.contexts.for(user, claims.scope);
    const info = await this.agent.run<{ type: string; size: number }>(context, 'stat', { path: claims.path });
    if (info.type !== 'file') throw new BadRequestException('Скачивать можно только файлы');

    const name = posix.basename(claims.path);
    const mime = INLINE[posix.extname(name).toLowerCase()];
    const show = inline === '1' && !!mime;

    let start = 0;
    let end = info.size - 1;
    // Range нужен для перемотки видео и музыки
    const ranges = req.range(info.size);
    if (Array.isArray(ranges) && ranges.length === 1) {
      ({ start, end } = ranges[0]!);
      res.status(206).setHeader('Content-Range', `bytes ${start}-${end}/${info.size}`);
    } else if (ranges === -1) {
      res.status(416).setHeader('Content-Range', `bytes */${info.size}`).end();
      return;
    }

    res.setHeader('Content-Type', show ? mime : 'application/octet-stream');
    res.setHeader('Content-Disposition', `${show ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(name)}`);
    res.setHeader('Content-Length', Math.max(0, end - start + 1));
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (info.size === 0) return void res.end();

    const child = this.agent.spawn(context, 'read', { path: claims.path, start, end });
    child.stderr.resume();
    res.on('close', () => child.kill());
    // ошибка здесь обычно означает, что клиент закрыл соединение
    await pipeline(child.stdout, res).catch(() => undefined);
  }
}
