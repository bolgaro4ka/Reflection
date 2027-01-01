import { ConnectedSocket, MessageBody, OnGatewayDisconnect, OnGatewayInit, SubscribeMessage, WebSocketGateway } from '@nestjs/websockets';
import { lookup } from 'node:dns/promises';
import { execFileSync, spawn } from 'node:child_process';
import { randomUUID }  from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdtemp, rm, stat, writeFile } from 'node:fs/promises';
import { BlockList } from 'node:net';
import { tmpdir } from 'node:os';
import { join, parse, posix } from 'node:path';
import { chromium, type BrowserContext, type CDPSession, type FileChooser, type Page } from 'playwright';
import type { Namespace, Socket } from 'socket.io';

import { TokenService } from '../auth/token.service.js';
import { config } from '../config.js';
import { AgentService } from '../files/agent.service.js';
import { FsContextService } from '../files/context.service.js';
import type { User } from '../users/user.entity.js';

const local = new BlockList();
for (const [ip, bits] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.168.0.0', 16]] as const) local.addSubnet(ip, bits);
local.addAddress('::1', 'ipv6');
local.addSubnet('fc00::', 7, 'ipv6');
local.addSubnet('fe80::', 10, 'ipv6');

const TYPES: Record<string, string> = {
  html: 'text/html; charset=utf-8', htm: 'text/html; charset=utf-8', xhtml: 'application/xhtml+xml',
  mhtml: 'multipart/related', svg: 'image/svg+xml', pdf: 'application/pdf', xml: 'text/xml',
  css: 'text/css', js: 'text/javascript', mjs: 'text/javascript', json: 'application/json',
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp',
  mp4: 'video/mp4', webm: 'video/webm', mp3: 'audio/mpeg', woff2: 'font/woff2',
};

interface Session {
  socket: Socket; ctx: BrowserContext; tabs: Map<number, Page>;
  active: number; next: number; cdp?: CDPSession; size: { width: number; height: number }; chooser?: FileChooser; files: { name: string; mimeType: string; parts: Buffer[] }[]; queue: Promise<unknown>;
}

@WebSocketGateway({ namespace: '/browser', cors: { origin: config.corsOrigin } })
export class BrowserGateway implements OnGatewayInit, OnGatewayDisconnect {
  private readonly sessions = new Map<number, Promise<Session>>();
  constructor(
    private readonly tokens: TokenService,
    private readonly agent: AgentService,
    private readonly contexts: FsContextService,
  ) {}

  /**
   * Файл сервера открывается по адресу со случайным именем хоста: доступна только его папка,
   * читается она с правами пользователя, а внешние запросы запрещены через CSP
   */
  private async openFile(s: Session, path: string, scope: 'home' | 'system') {
    const fs = this.contexts.for(s.socket.data.user as User, scope);
    const dir = posix.dirname(posix.normalize('/' + path));
    const origin = `https://${randomUUID()}.webos.invalid`;
    await s.ctx.route(`${origin}/**`, async (route) => {
      try {
        const file = posix.join(dir, posix.normalize(decodeURIComponent(new URL(route.request().url()).pathname)));
        const ext = posix.extname(file).slice(1).toLowerCase();
        await route.fulfill({
          body: await this.read(fs, file),
          contentType: TYPES[ext] ?? 'application/octet-stream',
          headers: { 'content-security-policy': "default-src 'self' 'unsafe-inline' data: blob:; form-action 'none'" },
        });
      } catch {
        await route.fulfill({ status: 404, body: 'Файл не найден' });
      }
    });
    let page = s.tabs.get(s.active)!;
    if (page.url() !== 'about:blank') page = await s.ctx.newPage();
    await page.goto(`${origin}/${encodeURIComponent(posix.basename(path))}`);
  }

  private read(fs: Parameters<AgentService['spawn']>[0], path: string) {
    return new Promise<Buffer>((resolve, reject) => {
      const child = this.agent.spawn(fs, 'read', { path });
      const out: Buffer[] = [];
      let size = 0;
      child.stdout.on('data', (c: Buffer) => { out.push(c); if ((size += c.length) > 50e6) child.kill(); });
      child.stderr.resume();
      child.on('error', reject);
      child.on('close', (code) => (code === 0 ? resolve(Buffer.concat(out)) : reject(new Error('read'))));
    });
  }

  /** Сохраняет в ~/downloads от имени пользователя, не затирая существующие файлы */
  private async save(s: Session, source: string, name: string) {
    const fs = this.contexts.for(s.socket.data.user as User, 'home');
    await this.agent.run(fs, 'mkdir', { path: '/downloads' }).catch(() => {});
    const { name: base, ext } = parse(name.replace(/[/\\\0]/g, '_'));
    const { size } = await stat(source);
    for (let i = 0; i < 100; i++) {
      const file = `${base}${i ? ` (${i})` : ''}${ext}`;
      try {
        await this.agent.run(fs, 'put', { path: `/downloads/${file}`, size, overwrite: false }, createReadStream(source));
        return s.socket.emit('notice', `Сохранено на сервере: downloads/${file}`);
      } catch (e) {
        if ((e as { status?: number }).status !== 409) throw e;
      }
    }
  }

  /** Отдельный звуковой выход на пользователя; его монитор уходит клиенту как PCM */
  private audio(socket: Socket, sink: string) {
    const module = execFileSync('pactl', ['load-module', 'module-null-sink', `sink_name=${sink}`]).toString().trim();
    const ff = spawn('ffmpeg', ['-loglevel', 'error', '-f', 'pulse', '-fragment_size', '3840', '-i', `${sink}.monitor`, '-ac', '2', '-ar', '48000', '-f', 's16le', 'pipe:1']);
    let rest = Buffer.alloc(0);
    ff.on('error', () => socket.emit('notice', 'Звук недоступен: не найден ffmpeg'));
    ff.stdout.on('data', (chunk: Buffer) => {
      const data = Buffer.concat([rest, chunk]);
      const full = data.length - (data.length % 4);
      rest = data.subarray(full);
      socket.volatile.emit('audio', data.subarray(0, full));
    });
    return () => { ff.kill(); try { execFileSync('pactl', ['unload-module', module]); } catch {} };
  }

  afterInit(server: Namespace) {
    server.use((socket, next) => {
      this.tokens.verify<{ exp: number }>(String(socket.handshake.auth?.token), 'access').then(({ user, claims }) => {
        socket.data.user = user;
        const timer = setTimeout(() => socket.disconnect(true), claims.exp * 1000 - Date.now());
        socket.on('disconnect', () => clearTimeout(timer));
        next();
      }, () => next(new Error('Требуется вход')));
    });
  }

  async handleDisconnect(socket: Socket) {
    const id = (socket.data.user as User | undefined)?.id;
    const s = id === undefined ? undefined : await this.sessions.get(id)?.catch(() => undefined);
    if (s && s.socket === socket) {
      this.sessions.delete(id!);
      await s.ctx.close();
    }
  }

  @SubscribeMessage('start')
  async start(@ConnectedSocket() socket: Socket, @MessageBody() size: Session['size']) {
    const user = socket.data.user as User;
    try {
      const old = await this.sessions.get(user.id)?.catch(() => undefined);
      if (old) { old.socket.disconnect(true); this.sessions.delete(user.id); await old.ctx.close(); }
      const created = this.create(socket, user, size);
      this.sessions.set(user.id, created);
      const s = await created;
      await this.activate(s, s.active);
      return { ok: true };
    } catch (error) {
      this.sessions.delete(user.id);
      return { ok: false, error: (error as Error).message };
    }
  }

  private async create(socket: Socket, user: User, size: Session['size']): Promise<Session> {
    const sink = `webos_${user.id}`;
    let stopAudio = () => {};
    try { stopAudio = this.audio(socket, sink); } catch { socket.emit('notice', 'Звук недоступен: не запущен PulseAudio'); }
    const env: Record<string, string> = { PULSE_SINK: sink };
    // секреты сервера браузеру не передаются
    for (const k of ['PATH', 'HOME', 'DISPLAY', 'LANG', 'XDG_RUNTIME_DIR', 'PULSE_SERVER']) if (process.env[k]) env[k] = process.env[k]!;
    const ctx = await chromium.launchPersistentContext(join(config.dataDir, 'browser', String(user.id)), {
      viewport: size, acceptDownloads: true, env,
      // обычный Google Chrome с окном (на Xvfb), а не headless в режиме автотестов
      channel: 'chrome', headless: false, chromiumSandbox: process.getuid?.() !== 0,
      ignoreDefaultArgs: ['--enable-automation', '--mute-audio'],
      args: ['--disable-blink-features=AutomationControlled', '--autoplay-policy=no-user-gesture-required',
        '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding'],
      proxy: process.env.BROWSER_PROXY ? { server: process.env.BROWSER_PROXY } : undefined,
    });
    if (user.role !== 'admin') {
      // обычным пользователям закрыт доступ к локальной сети сервера
      await ctx.route('**/*', async (route) => {
        try {
          const host = new URL(route.request().url()).hostname.replace(/[[\]]/g, '');
          const ips = await lookup(host, { all: true });
          if (ips.some((a) => local.check(a.address, a.family === 6 ? 'ipv6' : 'ipv4'))) return route.abort();
          return route.continue();
        } catch { return route.abort(); }
      });
    }
    const s: Session = { socket, ctx, tabs: new Map(), active: 0, next: 1, size, files: [], queue: Promise.resolve() };
    ctx.on('close', stopAudio);
    ctx.on('page', (page) => { const id = this.add(s, page); void this.activate(s, id); });
    s.active = this.add(s, ctx.pages()[0] ?? (await ctx.newPage()));
    return s;
  }

  private add(s: Session, page: Page) {
    const found = [...s.tabs].find(([, p]) => p === page);
    if (found) return found[0];
    const id = s.next++;
    s.tabs.set(id, page);
    page.on('framenavigated', () => void this.sync(s));
    page.on('load', () => void this.sync(s));
    page.on('dialog', (d) => { s.socket.emit('notice', d.message()); void (d.type() === 'alert' ? d.accept() : d.dismiss()); });
    page.on('download', async (d) => {
      try { await this.save(s, await d.path(), d.suggestedFilename()); }
      catch (e) { s.socket.emit('notice', `Не удалось скачать: ${(e as Error).message}`); }
    });
    page.on('filechooser', (chooser) => { s.chooser = chooser; s.socket.emit('filechooser', chooser.isMultiple()); });
    page.on('close', () => {
      s.tabs.delete(id);
      const last = [...s.tabs.keys()].pop();
      if (s.active === id && last) void this.activate(s, last);
      else void this.sync(s);
    });
    return id;
  }

  private async sync(s: Session) {
    const tabs = await Promise.all([...s.tabs].map(async ([id, p]) => ({ id, url: p.url(), title: await p.title().catch(() => '') })));
    s.socket.emit('tabs', { tabs, active: s.active });
  }

  private async activate(s: Session, id: number) {
    const page = s.tabs.get(id);
    if (!page) return;
    await s.cdp?.detach().catch(() => {});
    s.active = id;
    await page.setViewportSize(s.size);
    await page.bringToFront();
    const cdp = (s.cdp = await s.ctx.newCDPSession(page));
    cdp.on('Page.screencastFrame', ({ data, sessionId }) => {
      s.socket.volatile.emit('frame', data);
      void cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
    });
    await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 80 });
    await this.sync(s);
  }

  // файлы идут кусками: socket.io по умолчанию не принимает сообщения больше 1 МБ
  @SubscribeMessage('upload')
  async upload(@ConnectedSocket() socket: Socket, @MessageBody() m: { index: number; name: string; mimeType: string; data?: Buffer; done?: boolean }) {
    const s = await this.sessions.get((socket.data.user as User).id);
    if (!s || s.socket !== socket) return { ok: false };
    if (m.done) {
      await s.chooser?.setFiles(s.files.map((f) => ({ name: f.name, mimeType: f.mimeType, buffer: Buffer.concat(f.parts) }))).catch((e) => socket.emit('notice', e.message));
      s.files = []; s.chooser = undefined;
    } else {
      (s.files[m.index] ??= { name: m.name, mimeType: m.mimeType, parts: [] }).parts.push(m.data!);
      if (s.files.flatMap((f) => f.parts).reduce((n, p) => n + p.length, 0) > 50e6) { s.files = []; return { ok: false }; }
    }
    return { ok: true };
  }

  @SubscribeMessage('cmd')
  async cmd(@ConnectedSocket() socket: Socket, @MessageBody() m: any) {
    const s = await this.sessions.get((socket.data.user as User).id);
    if (!s || s.socket !== socket) return;
    const run = async () => {
      const page = s.tabs.get(s.active)!;
      switch (m.type) {
        // навигацию не ждём, чтобы работала кнопка «Стоп» и ввод
        case 'go': if (/^https?:/i.test(m.url)) void page.goto(m.url).catch((e) => socket.emit('notice', e.message.split('\n')[0])); break;
        case 'openFile': await this.openFile(s, m.path, m.scope); break;
        case 'back': void page.goBack().catch(() => {}); break;
        case 'forward': void page.goForward().catch(() => {}); break;
        case 'reload': void page.reload().catch(() => {}); break;
        case 'stop': await page.evaluate(() => window.stop()); break;
        case 'new': await s.ctx.newPage(); break;
        case 'activate': await this.activate(s, m.id); break;
        case 'close': if (s.tabs.size === 1) await s.ctx.newPage(); await s.tabs.get(m.id)?.close(); break;
        case 'resize': s.size = { width: m.width, height: m.height }; await page.setViewportSize(s.size); break;
        case 'move': await page.mouse.move(m.x, m.y); break;
        case 'down': await page.mouse.move(m.x, m.y); await page.mouse.down({ button: m.button, clickCount: m.count }); break;
        case 'up': await page.mouse.up({ button: m.button, clickCount: m.count }); break;
        case 'wheel': await page.mouse.wheel(m.dx, m.dy); break;
        case 'keydown': await page.keyboard.down(m.key); break;
        case 'keyup': await page.keyboard.up(m.key); break;
        case 'text': await page.keyboard.insertText(m.text); break;
        case 'find': await page.evaluate((q) => (window as any).find(q, false, false, true), m.text); break;
        case 'copy': socket.emit('copy', await page.evaluate(() => String(getSelection()))); break;
        case 'pdf': {
          // page.pdf() работает только в headless, поэтому через протокол DevTools
          const { data } = await (await s.ctx.newCDPSession(page)).send('Page.printToPDF', { printBackground: true });
          const dir = await mkdtemp(join(tmpdir(), 'pdf-'));
          await writeFile(join(dir, 'page.pdf'), Buffer.from(data, 'base64'));
          await this.save(s, join(dir, 'page.pdf'), 'page.pdf').finally(() => rm(dir, { recursive: true }));
          break;
        }
      }
    };
    s.queue = s.queue.then(run).catch(() => {});
  }
}
