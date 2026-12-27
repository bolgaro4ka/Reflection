import { CanActivate, ExecutionContext, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';

import type { Role, User } from '../users/user.entity.js';
import { IS_PUBLIC, ROLES } from './decorators.js';
import { TokenService } from './token.service.js';

/** Подключён глобально: всё закрыто, пока явно не помечено @Public() */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly tokens: TokenService,
  ) {}

  async canActivate(context: ExecutionContext) {
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets)) return true;
    // у websocket своя проверка при подключении
    if (context.getType() !== 'http') return true;

    const request = context.switchToHttp().getRequest<Request & { user?: User }>();
    const [scheme, token] = request.headers.authorization?.split(' ') ?? [];
    if (scheme !== 'Bearer' || !token) throw new UnauthorizedException('Требуется вход');
    request.user = (await this.tokens.verify(token, 'access')).user;

    const roles = this.reflector.getAllAndOverride<Role[]>(ROLES, targets);
    if (roles && !roles.includes(request.user.role)) throw new ForbiddenException('Недостаточно прав');
    return true;
  }
}
