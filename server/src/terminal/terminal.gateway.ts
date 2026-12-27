import {
  ConnectedSocket, MessageBody, OnGatewayDisconnect, OnGatewayInit, SubscribeMessage, WebSocketGateway,
} from '@nestjs/websockets';
import type { Namespace, Socket } from 'socket.io';

import { TokenService } from '../auth/token.service.js';
import { config } from '../config.js';
import type { User } from '../users/user.entity.js';
import { type Client, TerminalService } from './terminal.service.js';

interface Message {
  id?: string;
  data?: string;
  cols?: number;
  rows?: number;
  cwd?: string;
  chars?: number;
}

@WebSocketGateway({ namespace: '/terminal', cors: { origin: config.corsOrigin } })
export class TerminalGateway implements OnGatewayInit, OnGatewayDisconnect {
  private readonly clients = new WeakMap<Socket, Client>();

  constructor(
    private readonly terminals: TerminalService,
    private readonly tokens: TokenService,
  ) {}

  /** Без действительного токена соединение не устанавливается */
  afterInit(server: Namespace) {
    server.use((socket, next) => {
      this.tokens.verify<{ exp: number }>(String(socket.handshake.auth?.token), 'access').then(
        ({ user, claims }) => {
          socket.data.user = user;
          // по истечении токена соединение закрывается
          const timer = setTimeout(() => socket.disconnect(true), claims.exp * 1000 - Date.now());
          socket.on('disconnect', () => clearTimeout(timer));
          next();
        },
        () => next(new Error('Требуется вход')),
      );
    });
  }

  handleDisconnect(socket: Socket) {
    const client = this.clients.get(socket);
    if (client) this.terminals.detach(client);
  }

  @SubscribeMessage('list')
  list(@ConnectedSocket() socket: Socket) {
    return this.fresh(socket, (user) => ({ sessions: this.terminals.list(user.id) }));
  }

  @SubscribeMessage('create')
  create(@ConnectedSocket() socket: Socket, @MessageBody() body: Message) {
    return this.fresh(socket, (user) => ({ id: this.terminals.create(user, this.client(socket), body ?? {}) }));
  }

  @SubscribeMessage('attach')
  attach(@ConnectedSocket() socket: Socket, @MessageBody() body: Message) {
    return this.fresh(socket, (user) => ({
      history: this.terminals.attach(user.id, body?.id, this.client(socket)),
    }));
  }

  @SubscribeMessage('input')
  input(@ConnectedSocket() socket: Socket, @MessageBody() body: Message) {
    return this.handle(socket, (user) => this.terminals.write(user.id, body?.id, body?.data));
  }

  @SubscribeMessage('resize')
  resize(@ConnectedSocket() socket: Socket, @MessageBody() body: Message) {
    return this.handle(socket, (user) => this.terminals.resize(user.id, body?.id, body?.cols, body?.rows));
  }

  @SubscribeMessage('ack')
  ack(@ConnectedSocket() socket: Socket, @MessageBody() body: Message) {
    return this.handle(socket, (user) => this.terminals.ack(user.id, body?.id, body?.chars));
  }

  @SubscribeMessage('kill')
  kill(@ConnectedSocket() socket: Socket, @MessageBody() body: Message) {
    return this.handle(socket, (user) => this.terminals.kill(user.id, body?.id));
  }

  /**
   * Синхронно, чтобы нажатия клавиш не поменялись местами.
   * При выходе или смене пароля сессии убиваются через TerminalService.killAll.
   */
  private handle(socket: Socket, action: (user: User) => object | void) {
    try {
      return { ok: true, ...action(socket.data.user as User) };
    } catch (error) {
      return { ok: false, error: (error as Error).message };
    }
  }

  /** Перед открытием терминала токен проверяется заново (мог быть отозван) */
  private async fresh(socket: Socket, action: (user: User) => object | void) {
    try {
      const { user } = await this.tokens.verify(String(socket.handshake.auth?.token), 'access');
      socket.data.user = user;
    } catch {
      socket.disconnect(true);
      return { ok: false, error: 'Требуется вход' };
    }
    return this.handle(socket, action);
  }

  private client(socket: Socket) {
    let client = this.clients.get(socket);
    if (!client) {
      client = {
        output: (id, data) => socket.emit('output', { id, data }),
        exit: (id, exitCode) => socket.emit('exit', { id, exitCode }),
      };
      this.clients.set(socket, client);
    }
    return client;
  }
}
