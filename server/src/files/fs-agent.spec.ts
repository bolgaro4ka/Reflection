import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';

const source = readFileSync(new URL('./fs-agent.cjs', import.meta.url), 'utf8');
const base = mkdtempSync(join(tmpdir(), 'agent-'));
const home = join(base, 'home');
mkdirSync(join(home, '.bin'), { recursive: true });
mkdirSync(join(home, 'docs'));
writeFileSync(join(base, 'secret'), 'secret');
symlinkSync(join(base, 'secret'), join(home, 'link'));

function agent(op: string, params: object = {}, input = '') {
  const request = { op, home, root: home, systemDirs: ['.bin', 'docs'], ...params };
  const run = spawnSync(process.execPath, ['-e', source], { input, env: { FS_REQUEST: JSON.stringify(request) } });
  if (run.status !== 0) return { error: JSON.parse(run.stderr.toString()).code as string };
  return { data: op === 'read' ? run.stdout.toString() : JSON.parse(run.stdout.toString()) };
}

describe('fs-agent', () => {
  afterAll(() => rmSync(base, { recursive: true, force: true }));

  it('записывает и читает файл', () => {
    expect(agent('create', { path: '/docs/a.txt' }).error).toBeUndefined();
    agent('write', { path: '/docs/a.txt' }, 'привет');
    expect(agent('readText', { path: '/docs/a.txt', limit: 100 }).data.content).toBe('привет');
    expect(agent('read', { path: '/docs/a.txt', start: 0, end: 1 }).data).toBe('п');
  });

  it('не выпускает за пределы папки', () => {
    expect(agent('readText', { path: '/link', limit: 100 }).error).toBe('EACCES');
    expect(agent('write', { path: '/link' }, 'x').error).toBe('EACCES');
    // ".." не поднимается выше корня
    expect(agent('stat', { path: '/../../secret' }).error).toBe('ENOENT');
  });

  it('защищает системные папки', () => {
    expect(agent('remove', { path: '/docs' }).error).toBe('EPERM');
    expect(agent('remove', { path: '/' }).error).toBe('EPERM');
    expect(agent('rename', { path: '/.bin', to: '/x' }).error).toBe('EPERM');
  });

  it('не затирает при переименовании', () => {
    agent('create', { path: '/docs/b.txt' });
    expect(agent('rename', { path: '/docs/a.txt', to: '/docs/b.txt' }).error).toBe('EEXIST');
  });

  it('удаляет в корзину и восстанавливает', () => {
    agent('remove', { path: '/docs/a.txt' });
    const [item] = agent('trashList').data;
    expect(item.name).toBe('a.txt');
    expect(agent('trashRestore', { id: item.id }).error).toBeUndefined();
    expect(agent('trashList').data).toEqual([]);
  });

  it('отвергает неполную загрузку', () => {
    expect(agent('put', { path: '/docs/c', size: 10 }, 'abc').error).toBe('EINVAL');
    expect(agent('put', { path: '/docs/c', size: 3 }, 'abc').error).toBeUndefined();
  });
});
