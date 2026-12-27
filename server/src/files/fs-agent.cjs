'use strict';
/*
 * Выполняет ОДНУ файловую операцию и завершается.
 * Сервер запускает этот код отдельным процессом с uid пользователя,
 * поэтому права доступа проверяет ядро Linux.
 *
 * Запрос: переменная окружения FS_REQUEST (JSON).
 * Данные: stdin (put, write). Результат: stdout. Ошибка: stderr (JSON), код 1.
 * Только стандартная библиотека: файл передаётся в `node -e`.
 */
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const { pipeline } = require('node:stream/promises');

const req = JSON.parse(process.env.FS_REQUEST);

const fail = (code, message) => {
  throw Object.assign(new Error(message), { code });
};

const inside = (root, target) => {
  const rel = path.relative(root, target);
  return rel === '' || (rel !== '..' && !rel.startsWith('..' + path.sep) && !path.isAbsolute(rel));
};

const lstatOrNull = (p) => fsp.lstat(p).catch((e) => (e.code === 'ENOENT' ? null : Promise.reject(e)));

/** realpath для пути, конец которого может ещё не существовать */
async function realish(p) {
  try {
    return await fsp.realpath(p);
  } catch (e) {
    if (e.code !== 'ENOENT') throw e;
    // битая ссылка: не позволяем создать файл «по ту сторону» от неё
    if (await lstatOrNull(p)) fail('EACCES', 'Ссылка ведёт в никуда');
    return path.join(await realish(path.dirname(p)), path.basename(p));
  }
}

/** Проверяет, что абсолютный путь не выходит из root (в том числе через симлинки) */
async function guard(abs, follow) {
  const root = await fsp.realpath(req.root);
  const real = follow
    ? await realish(abs)
    : path.join(await realish(path.dirname(abs)), path.basename(abs));
  if (!inside(root, real)) fail('EACCES', 'Путь выходит за пределы разрешённой папки');
  return real;
}

/** Виртуальный путь ("/docs/a.txt" относительно root) в настоящий */
const resolve = (virtual, follow = true) =>
  guard(path.join(req.root, path.posix.normalize('/' + (virtual ?? ''))), follow);

/** Системные папки нельзя удалить, переименовать или переместить */
async function assertMutable(target) {
  const home = await fsp.realpath(req.home);
  const locked = [await fsp.realpath(req.root), home, ...req.systemDirs.map((d) => path.join(home, d))];
  // нельзя трогать и папки, внутри которых лежит домашняя
  if (locked.includes(target) || inside(target, home)) fail('EPERM', 'Это системная папка');
}

async function assertFree(target) {
  if (await lstatOrNull(target)) fail('EEXIST', 'Такое имя уже занято');
}

async function move(from, to) {
  if (inside(from, to)) fail('EINVAL', 'Нельзя переместить папку внутрь самой себя');
  await assertFree(to);
  try {
    await fsp.rename(from, to);
  } catch (e) {
    if (e.code !== 'EXDEV') throw e; // другой диск: копируем и удаляем
    await fsp.cp(from, to, { recursive: true, verbatimSymlinks: true, preserveTimestamps: true });
    await fsp.rm(from, { recursive: true, force: true });
  }
}

async function describe(abs, name = path.basename(abs)) {
  const stat = await fsp.lstat(abs);
  const link = stat.isSymbolicLink();
  const target = link ? await fsp.stat(abs).catch(() => null) : stat;
  return {
    name,
    type: target?.isDirectory() ? 'directory' : 'file',
    isSymlink: link,
    size: target?.size ?? 0,
    mtime: stat.mtimeMs,
    mode: (stat.mode & 0o777).toString(8),
  };
}

const binDir = () => path.join(req.home, '.bin');

function trashEntry(id) {
  if (!/^[a-z0-9-]+$/.test(id)) fail('EINVAL', 'Некорректный идентификатор');
  return path.join(binDir(), id);
}

const readMeta = async (id) =>
  JSON.parse(await fsp.readFile(path.join(trashEntry(id), 'meta.json'), 'utf8'));

async function receive(target) {
  const tmp = path.join(path.dirname(target), `.upload-${crypto.randomUUID()}`);
  try {
    await pipeline(process.stdin, fs.createWriteStream(tmp, { flags: 'wx' }));
    // оборванная загрузка не должна превратиться в «целый» файл
    if ((await fsp.stat(tmp)).size !== req.size) fail('EINVAL', 'Файл передан не полностью');
    if (!req.overwrite) await assertFree(target);
    await fsp.rename(tmp, target);
  } finally {
    await fsp.rm(tmp, { force: true });
  }
}

const ops = {
  async list() {
    const dir = await resolve(req.path);
    const names = await fsp.readdir(dir);
    const items = await Promise.all(names.map((n) => describe(path.join(dir, n), n).catch(() => null)));
    return items
      .filter(Boolean)
      .sort((a, b) => (a.type === b.type ? a.name.localeCompare(b.name) : a.type === 'directory' ? -1 : 1));
  },

  async stat() {
    return describe(await resolve(req.path));
  },

  async mkdir() {
    await fsp.mkdir(await resolve(req.path, false));
  },

  async create() {
    await fsp.writeFile(await resolve(req.path, false), '', { flag: 'wx' });
  },

  async readText() {
    const file = await resolve(req.path);
    const stat = await fsp.stat(file);
    if (!stat.isFile()) fail('EINVAL', 'Это не файл');
    if (stat.size > req.limit) fail('EFBIG', 'Файл слишком большой для редактора');
    const data = await fsp.readFile(file);
    if (data.includes(0)) fail('EBINARY', 'Это бинарный файл, скачайте его');
    return { content: data.toString('utf8'), size: stat.size, mtime: stat.mtimeMs };
  },

  async write() {
    const file = await resolve(req.path);
    const current = await lstatOrNull(file);
    if (req.expectedMtime !== undefined && current && current.mtimeMs !== req.expectedMtime) {
      fail('ECONFLICT', 'Файл изменился после того, как вы его открыли');
    }
    const chunks = [];
    for await (const chunk of process.stdin) chunks.push(chunk);
    await fsp.writeFile(file, Buffer.concat(chunks));
    return { mtime: (await fsp.stat(file)).mtimeMs };
  },

  async put() {
    await receive(await resolve(req.path, false));
  },

  /** Единственная операция, где в stdout идут байты файла, а не JSON */
  async read() {
    const file = await resolve(req.path);
    await pipeline(fs.createReadStream(file, { start: req.start, end: req.end }), process.stdout);
    return undefined;
  },

  async rename() {
    const from = await resolve(req.path, false);
    await assertMutable(from);
    await move(from, await resolve(req.to, false));
  },

  async copy() {
    const from = await resolve(req.path);
    const to = await resolve(req.to, false);
    if (inside(from, to)) fail('EINVAL', 'Нельзя копировать папку внутрь самой себя');
    await assertFree(to);
    await fsp.cp(from, to, { recursive: true, verbatimSymlinks: true });
  },

  /** Удаление: в корзину или насовсем */
  async remove() {
    const target = await resolve(req.path, false);
    await assertMutable(target);
    await fsp.lstat(target);

    const bin = await realish(binDir());
    if (req.permanent || inside(bin, target)) {
      await fsp.rm(target, { recursive: true });
      return;
    }

    const id = `${Date.now().toString(36)}-${crypto.randomBytes(4).toString('hex')}`;
    const entry = trashEntry(id);
    await fsp.mkdir(entry, { recursive: true });
    const meta = { id, name: path.basename(target), originalPath: target, deletedAt: Date.now() };
    await fsp.writeFile(path.join(entry, 'meta.json'), JSON.stringify(meta));
    try {
      await move(target, path.join(entry, 'data'));
    } catch (e) {
      await fsp.rm(entry, { recursive: true, force: true });
      throw e;
    }
  },

  async trashList() {
    const ids = await fsp.readdir(binDir());
    const items = await Promise.all(ids.map((id) => readMeta(id).catch(() => null)));
    return items.filter(Boolean).sort((a, b) => b.deletedAt - a.deletedAt);
  },

  async trashRestore() {
    const meta = await readMeta(req.id);
    // meta.json пользователь может отредактировать, поэтому путь проверяется заново
    const target = await guard(path.resolve(String(meta.originalPath)), false);
    await assertFree(target);
    await fsp.mkdir(path.dirname(target), { recursive: true });
    await move(path.join(trashEntry(req.id), 'data'), target);
    await fsp.rm(trashEntry(req.id), { recursive: true });
  },

  async trashDelete() {
    const ids = req.id ? [req.id] : await fsp.readdir(binDir());
    for (const id of ids) {
      const target = req.id ? trashEntry(id) : path.join(binDir(), id);
      await fsp.rm(target, { recursive: true, force: !req.id });
    }
  },
};

(async () => {
  const result = await ops[req.op]();
  if (req.op !== 'read') process.stdout.write(JSON.stringify(result ?? { ok: true }));
})().catch((e) => {
  process.stderr.write(JSON.stringify({ code: e.code ?? 'UNKNOWN', message: e.message }));
  process.exitCode = 1;
});
