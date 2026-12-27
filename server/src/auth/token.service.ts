import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { User } from '../users/user.entity.js';

/** access: обычный вход, download: короткий токен для ссылки на файл */
type TokenType = 'access' | 'download';

@Injectable()
export class TokenService {
  constructor(
    private readonly jwt: JwtService,
    @InjectRepository(User) private readonly users: Repository<User>,
  ) {}

  sign(user: User, typ: TokenType, payload: object = {}, expiresIn?: number) {
    const claims = { ...payload, sub: String(user.id), ver: user.tokenVersion, typ };
    return this.jwt.signAsync(claims, expiresIn ? { expiresIn } : {});
  }

  /** Пользователь каждый раз берётся из базы: удаление и смена пароля действуют сразу */
  async verify<T = object>(token: string, typ: TokenType) {
    try {
      const claims = await this.jwt.verifyAsync(token);
      const user = await this.users.findOneBy({ id: Number(claims.sub) });
      if (user && claims.typ === typ && claims.ver === user.tokenVersion) {
        return { user, claims: claims as T };
      }
    } catch {
      // подпись или срок действия
    }
    throw new UnauthorizedException('Требуется вход');
  }
}
