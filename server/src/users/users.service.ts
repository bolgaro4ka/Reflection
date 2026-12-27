import { BadRequestException, ConflictException, Injectable, Logger, NotFoundException, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { config } from '../config.js';
import { AccountsService } from '../system/accounts.service.js';
import { TerminalService } from '../terminal/terminal.service.js';
import { hashPassword } from './password.js';
import { User } from './user.entity.js';
import type { CreateUserDto } from './users.dto.js';

export const publicUser = ({ id, username, role, createdAt }: User) => ({ id, username, role, createdAt });

@Injectable()
export class UsersService implements OnModuleInit {
  private readonly logger = new Logger(UsersService.name);

  constructor(
    @InjectRepository(User) private readonly users: Repository<User>,
    private readonly accounts: AccountsService,
    private readonly terminals: TerminalService,
  ) {}

  /** Первый администратор создаётся из .env */
  async onModuleInit() {
    if (await this.users.count()) return;

    const { username, password } = config.admin;
    if (!username || !password) {
      this.logger.warn('Пользователей нет. Задайте ADMIN_USERNAME и ADMIN_PASSWORD и перезапустите сервер');
      return;
    }
    await this.create({ username, password, role: 'admin' });
    this.logger.log(`Создан администратор «${username}»`);
  }

  findById = (id: number) => this.users.findOneBy({ id });
  findByName = (username: string) => this.users.findOneBy({ username });
  list = async () => (await this.users.find({ order: { id: 'ASC' } })).map(publicUser);

  async create({ username, password, role }: CreateUserDto) {
    if (await this.findByName(username)) throw new ConflictException('Пользователь уже существует');

    const account = await this.accounts.provision(username, role === 'admin');
    const user = await this.users.save(
      this.users.create({
        username,
        role,
        passwordHash: await hashPassword(password),
        uid: account?.uid ?? null,
        gid: account?.gid ?? null,
      }),
    );
    return publicUser(user);
  }

  async setPassword(id: number, password: string) {
    const user = await this.get(id);
    user.passwordHash = await hashPassword(password);
    await this.revokeTokens(user);
  }

  async revokeTokens(user: User) {
    user.tokenVersion += 1;
    await this.users.save(user);
    this.terminals.killAll(user.id);
  }

  async remove(id: number, actorId: number) {
    if (id === actorId) throw new BadRequestException('Нельзя удалить самого себя');
    const user = await this.get(id);
    await this.users.remove(user);
    this.terminals.killAll(id);
    const account = user.uid && user.gid ? { uid: user.uid, gid: user.gid } : null;
    await this.accounts.remove(user.username, account);
  }

  private async get(id: number) {
    const user = await this.findById(id);
    if (!user) throw new NotFoundException('Пользователь не найден');
    return user;
  }
}
