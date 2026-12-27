import { Body, Controller, Get, HttpCode, HttpException, Ip, Patch, Post, UnauthorizedException } from '@nestjs/common';

import { SettingsService } from '../settings/settings.service.js';
import { hashPassword, verifyPassword } from '../users/password.js';
import type { User } from '../users/user.entity.js';
import { PasswordDto } from '../users/users.dto.js';
import { publicUser, UsersService } from '../users/users.service.js';
import { CurrentUser, Public } from './decorators.js';
import { LoginDto } from './login.dto.js';
import { TokenService } from './token.service.js';

const ATTEMPTS = 10;
const WINDOW_MS = 15 * 60_000;

@Controller('auth')
export class AuthController {
  private readonly attempts = new Map<string, { count: number; until: number }>();
  /** Чтобы по времени ответа нельзя было узнать, существует ли логин */
  private readonly dummyHash = hashPassword('dummy-password');

  constructor(
    private readonly users: UsersService,
    private readonly tokens: TokenService,
    private readonly settings: SettingsService,
  ) {}

  @Public()
  @Post('login')
  @HttpCode(200)
  async login(@Body() { username, password }: LoginDto, @Ip() ip: string) {
    const key = `${ip}:${username}`;
    this.limit(key);

    const user = await this.users.findByName(username);
    const valid = await verifyPassword(password, user?.passwordHash ?? (await this.dummyHash));
    if (!user || !valid) throw new UnauthorizedException('Неверный логин или пароль');

    this.attempts.delete(key);
    return { token: await this.tokens.sign(user, 'access'), ...(await this.session(user)) };
  }

  /** Восстановление сессии после перезагрузки страницы */
  @Get('me')
  me(@CurrentUser() user: User) {
    return this.session(user);
  }

  /** Выход на всех устройствах */
  @Post('logout')
  @HttpCode(204)
  async logout(@CurrentUser() user: User) {
    await this.users.revokeTokens(user);
  }

  @Patch('password')
  @HttpCode(204)
  async password(@CurrentUser() user: User, @Body() { password }: PasswordDto) {
    await this.users.setPassword(user.id, password);
  }

  /** Конфигурация системы отдаётся сразу вместе с пользователем */
  private async session(user: User) {
    return { user: publicUser(user), settings: await this.settings.read(user) };
  }

  private limit(key: string) {
    const now = Date.now();
    for (const [k, v] of this.attempts) if (v.until < now) this.attempts.delete(k);
    const entry = this.attempts.get(key) ?? { count: 0, until: now + WINDOW_MS };
    if (++entry.count > ATTEMPTS) throw new HttpException('Слишком много попыток, подождите', 429);
    this.attempts.set(key, entry);
  }
}
