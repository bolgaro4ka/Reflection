import { ConnectedSocket, MessageBody, OnGatewayDisconnect, OnGatewayInit, SubscribeMessage, WebSocketGateway } from '@nestjs/websockets';
import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { dirname, join, posix, resolve } from 'node:path';
import type { Namespace, Socket } from 'socket.io';

import { TokenService } from '../auth/token.service.js';
import { config } from '../config.js';
import { FsContextService } from '../files/context.service.js';
import type { User } from '../users/user.entity.js';

const WIN = process.platform === 'win32';
const W = 1280, H = 720, FPS = 60;
interface Start { command?: string; path?: string; scope?: 'home' | 'system'; runner?: 'wine' | 'umu-run' }

@WebSocketGateway({ namespace: '/stream', cors: { origin: config.corsOrigin } })
export class StreamGateway implements OnGatewayInit, OnGatewayDisconnect {
  private readonly sessions = new Map<string, { input: ChildProcess; stop: () => void }>();
  constructor(private readonly tokens: TokenService, private readonly contexts: FsContextService) {}

  afterInit(server: Namespace) {
    server.use((socket, next) => {
      this.tokens.verify<{ exp: number }>(String(socket.handshake.auth?.token), 'access').then(({ user, claims }) => {
        // запуск программ равен полному доступу к серверу
        if (user.role !== 'admin') return next(new Error('Только для администратора'));
        socket.data.user = user;
        const timer = setTimeout(() => socket.disconnect(true), claims.exp * 1000 - Date.now());
        socket.on('disconnect', () => clearTimeout(timer));
        next();
      }, () => next(new Error('Требуется вход')));
    });
  }

  handleConnection(socket: Socket) {
    socket.emit('info', { windows: WIN });
  }

  handleDisconnect(socket: Socket) {
    this.sessions.get(socket.id)?.stop();
    this.sessions.delete(socket.id);
  }

  @SubscribeMessage('start')
  async start(@ConnectedSocket() socket: Socket, @MessageBody() m: Start) {
    if (this.sessions.has(socket.id)) return { ok: false, error: 'Уже запущено' };
    // у Windows один рабочий стол на всех
    if (WIN && this.sessions.size) return { ok: false, error: 'Рабочий стол Windows занят' };
    const children: ChildProcess[] = [];
    const cleanup: (() => void)[] = [];
    const stop = () => {
      for (const c of children.reverse()) {
        if (!c.pid) continue;
        try {
          if (WIN) execFileSync('taskkill', ['/pid', String(c.pid), '/t', '/f']);
          else process.kill(-c.pid, 'SIGTERM');
        } catch {}
      }
      cleanup.forEach((f) => f());
    };
    // секреты сервера запускаемым программам не передаются
    const env: NodeJS.ProcessEnv = WIN ? { ...process.env } : { PATH: process.env.PATH, HOME: process.env.HOME, LANG: process.env.LANG, XDG_RUNTIME_DIR: process.env.XDG_RUNTIME_DIR };
    if (WIN) delete env.JWT_SECRET;
    const run = (cmd: string, args: string[], cwd?: string) => {
      const child = spawn(cmd, args, { env, cwd, detached: !WIN });
      child.on('error', (e) => socket.emit('log', `${cmd}: ${e.message}`));
      child.stderr.on('data', (d) => socket.emit('log', String(d).slice(-300)));
      children.push(child);
      return child;
    };
    this.sessions.set(socket.id, { input: undefined as never, stop });
    try {
      if (!WIN) {
        const x = run('Xvfb', ['-displayfd', '1', '-screen', '0', `${W}x${H}x24`, '-nolisten', 'tcp']);
        const [num] = await once(x.stdout, 'data', { signal: AbortSignal.timeout(5000) });
        env.DISPLAY = `:${String(num).trim()}`;
        env.PULSE_SINK = `stream_${String(num).trim()}`;
        const module = execFileSync('pactl', ['load-module', 'module-null-sink', `sink_name=${env.PULSE_SINK}`]).toString().trim();
        cleanup.push(() => { try { execFileSync('pactl', ['unload-module', module]); } catch {} });
        run('openbox', []).stdout.resume();
      }

      const grab = WIN
        ? ['-f', 'gdigrab', '-framerate', `${FPS}`, '-i', 'desktop']
        : ['-f', 'x11grab', '-framerate', `${FPS}`, '-video_size', `${W}x${H}`, '-i', env.DISPLAY!];
      const video = run('ffmpeg', ['-loglevel', 'error', '-fflags', 'nobuffer', ...grab,
        '-vf', `scale=${W}:${H}`, '-pix_fmt', 'yuv420p', '-c:v', 'libvpx', '-deadline', 'realtime', '-cpu-used', '8',
        '-lag-in-frames', '0', '-error-resilient', '1', '-threads', '4', '-b:v', '8M', '-g', `${FPS}`,
        '-f', 'ivf', '-flush_packets', '1', 'pipe:1']);
      // IVF: заголовок файла 32 байта, перед каждым кадром 12 байт с его размером
      let buf = Buffer.alloc(0), header = 32, waitKey = false;
      video.stdout.on('data', (chunk: Buffer) => {
        buf = Buffer.concat([buf, chunk]);
        if (header && buf.length >= header) { buf = buf.subarray(header); header = 0; }
        while (!header && buf.length >= 12 && buf.length >= 12 + buf.readUInt32LE(0)) {
          const end = 12 + buf.readUInt32LE(0);
          const frame = buf.subarray(12, end);
          buf = buf.subarray(end);
          const key = (frame[0]! & 1) === 0;
          // сеть не успевает: пропускаем до опорного кадра, чтобы не копить задержку
          if ((socket.conn as any).writeBuffer.length > 10) waitKey = true;
          if (waitKey && !key) continue;
          waitKey = false;
          socket.emit('video', frame, key);
        }
      });

      const device = process.env.STREAM_AUDIO_DEVICE ?? 'virtual-audio-capturer';
      const source = WIN
        ? ['-f', 'dshow', '-audio_buffer_size', '20', '-i', `audio=${device}`]
        : ['-f', 'pulse', '-fragment_size', '1920', '-i', `${env.PULSE_SINK}.monitor`];
      const audio = run('ffmpeg', ['-loglevel', 'error', ...source, '-ac', '2', '-ar', '48000', '-f', 's16le', '-flush_packets', '1', 'pipe:1']);
      let rest = Buffer.alloc(0);
      audio.stdout.on('data', (chunk: Buffer) => {
        const data = Buffer.concat([rest, chunk]);
        const full = data.length - (data.length % 4);
        rest = data.subarray(full);
        socket.volatile.emit('audio', data.subarray(0, full));
      });

      const input = run(WIN ? 'python' : 'python3', [resolve('src/stream/input.py')]);

      let file: string | undefined;
      if (m.path) {
        const { root } = this.contexts.for(socket.data.user as User, m.scope);
        file = join(root, posix.normalize('/' + m.path));
      }
      const target = file ?? m.command?.trim();
      if (target) {
        const isWindowsApp = /\.(exe|msi|bat)$/i.test(target);
        let [cmd, args] = [target, [] as string[]];
        if (/\.msi$/i.test(target)) [cmd, args] = WIN ? ['msiexec', ['/i', target]] : ['wine', ['msiexec', '/i', target]];
        else if (WIN && /\.bat$/i.test(target)) [cmd, args] = ['cmd', ['/c', target]];
        else if (!WIN && isWindowsApp) [cmd, args] = [m.runner === 'umu-run' ? 'umu-run' : 'wine', [target]];
        const app = run(cmd, args, file ? dirname(file) : undefined);
        app.stdout.resume();
      }
      this.sessions.set(socket.id, { input, stop });
      if (!socket.connected) this.handleDisconnect(socket);
      return { ok: true };
    } catch (error) {
      stop();
      this.sessions.delete(socket.id);
      return { ok: false, error: (error as Error).message };
    }
  }

  @SubscribeMessage('input')
  input(@ConnectedSocket() socket: Socket, @MessageBody() event: object) {
    this.sessions.get(socket.id)?.input?.stdin?.write(JSON.stringify(event) + '\n');
  }
}
