import { resolve } from 'node:path';
import { platform } from 'node:os'

const isWindows = platform() === 'win32'
// Node 22 умеет читать .env без сторонних пакетов
try {
  process.loadEnvFile();
} catch {
  // файла .env нет: берём переменные окружения как есть
}

const env = process.env;

const required = (name: string) => {
  const value = env[name];
  if (!value) throw new Error(`Не задана переменная окружения ${name}`);
  return value;
};

/**
 * linux: у каждого пользователя свой Linux-аккаунт (сервер должен работать от root).
 * none:  режим разработки, всё выполняется от пользователя, запустившего сервер.
 */
const isolation: 'linux' | 'none' = env.ISOLATION === 'linux' ? 'linux' : 'none';

export const config = {
  port: Number(env.PORT ?? 3000),
  host: env.HOST ?? '127.0.0.1',
  corsOrigin: (env.CORS_ORIGIN ?? 'http://localhost:5173').split(','),
  jwtSecret: required('JWT_SECRET'),
  jwtTtlSeconds: Number(env.JWT_TTL_SECONDS ?? 8 * 3600),
  dataDir: resolve(env.DATA_DIR ?? './data'),
  isolation,
  admin: { username: env.ADMIN_USERNAME, password: env.ADMIN_PASSWORD },
  maxUploadBytes: Number(env.MAX_UPLOAD_MB ?? 1024) * 1024 * 1024,
  terminal: {
    shell:
      process.env.TERMINAL_SHELL ??
      (isWindows ? 'powershell.exe' : '/bin/bash'),
    maxSessions: Number(process.env.TERMINAL_MAX_SESSIONS ?? 5),
    sandbox: (process.env.TERMINAL_SANDBOX as 'none' | 'bwrap') ?? 'none',
    maxProcesses: Number(process.env.TERMINAL_MAX_PROCESSES ?? 200),
    detachedTtlMs: Number(process.env.TERMINAL_DETACHED_TTL_MS ?? 10 * 60 * 1000),
  },
};
