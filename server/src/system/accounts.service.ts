import { Injectable } from '@nestjs/common';
import { execFile } from 'node:child_process';
import { chmod, chown, mkdir, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';

import { config } from '../config.js';
import { SYSTEM_DIRS } from '../files/agent.service.js';

const exec = promisify(execFile);
const PREFIX = 'webos_';

const PROFILE = `export PATH="$HOME/.local/bin:$PATH"
[ -n "$BASH_VERSION" ] && [ -f "$HOME/.bashrc" ] && . "$HOME/.bashrc"
`;
const BASHRC = `[[ $- == *i* ]] || return
PS1='\\[\\e[32m\\]\\u\\[\\e[0m\\]:\\[\\e[34m\\]\\w\\[\\e[0m\\]\\$ '
alias ls='ls --color=auto'
alias grep='grep --color=auto'
`;

/** Не перезаписывает существующее и не идёт по подложенным ссылкам */
const writeNew = (path: string, data: string) =>
  writeFile(path, data, { flag: 'wx' }).catch((e: NodeJS.ErrnoException) => {
    if (e.code !== 'EEXIST') throw e;
  });

export interface Account {
  uid: number;
  gid: number;
}

/** Домашние папки и соответствующие им Linux-аккаунты */
@Injectable()
export class AccountsService {
  homeOf(username: string) {
    return join(config.dataDir, 'homes', username);
  }

  /** Возвращает аккаунт только для обычного пользователя в режиме linux */
  async provision(username: string, isAdmin: boolean): Promise<Account | null> {
    const home = this.homeOf(username);
    // 711: пройти внутрь можно, посмотреть список чужих папок нельзя
    await mkdir(join(config.dataDir, 'homes'), { recursive: true });
    await chmod(config.dataDir, 0o711);
    await chmod(join(config.dataDir, 'homes'), 0o711);

    for (const dir of SYSTEM_DIRS) await mkdir(join(home, dir), { recursive: true });
    await writeNew(join(home, '.profile'), PROFILE);
    await writeNew(join(home, '.bashrc'), BASHRC);
    await chmod(home, 0o700);

    if (isAdmin || config.isolation !== 'linux') return null;

    const name = PREFIX + username;
    const id = async (flag: '-u' | '-g') => Number((await exec('id', [flag, name])).stdout);
    const exists = await id('-u').then(() => true, () => false);
    if (!exists) {
      await exec('useradd', [
        '--no-create-home', '--user-group', '--home-dir', home, '--shell', config.terminal.shell, name,
      ]);
    }
    const account = { uid: await id('-u'), gid: await id('-g') };
    // -h: менять владельца самих ссылок, а не того, на что они указывают
    await exec('chown', ['-R', '-h', `${account.uid}:${account.gid}`, home]);
    return account;
  }

  /** Файлы не уничтожаются, а переносятся в архив, доступный только root */
  async remove(username: string, account: Account | null) {
    if (account) {
      // pkill завершается с кодом 1, если процессов нет
      await exec('pkill', ['-KILL', '-u', String(account.uid)]).catch(() => undefined);
      await exec('userdel', [PREFIX + username]);
    }

    const archive = join(config.dataDir, 'deleted');
    await mkdir(archive, { recursive: true, mode: 0o700 });
    const target = join(archive, `${username}-${Date.now()}`);
    await rename(this.homeOf(username), target);
    // uid позже может достаться другому пользователю
    if (account) await chown(target, 0, 0);
  }
}
