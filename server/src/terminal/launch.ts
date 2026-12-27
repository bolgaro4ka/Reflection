import { existsSync } from 'node:fs'
import { platform } from 'node:os'
import { isAbsolute, join, posix } from 'node:path'

export interface LaunchParams {
  username: string
  home: string
  cwd: string
  shell: string
  account?: { uid: number; gid: number }
  sandbox: 'none' | 'bwrap'
  maxProcesses: number
}

const isWindows = platform() === 'win32'

/** Ищет исполняемый файл в PATH (только для Windows: existsSync('powershell.exe') вернёт false). */
function resolveWindowsExecutable(command: string, pathEnv: string): string | null {
  if (isAbsolute(command) && existsSync(command)) return command

  const exts = (process.env.PATHEXT ?? '.COM;.EXE;.BAT;.CMD')
    .split(';')
    .filter(Boolean)
  const dirs = pathEnv.split(';').filter(Boolean)

  for (const dir of dirs) {
    for (const ext of exts) {
      const candidate = join(dir, command.toLowerCase().endsWith(ext.toLowerCase()) ? command : command + ext)
      if (existsSync(candidate)) return candidate
    }
  }
  return null
}

export function buildLaunch({
  username,
  home,
  cwd,
  shell,
  account,
  sandbox,
  maxProcesses,
}: LaunchParams) {
  if (!shell) throw new Error('config.terminal.shell не задан')

  if (isWindows) return buildWindowsLaunch({ username, home, cwd, shell })

  // ---- Linux-ветка (как было) ----
  const local = `${home}/.local`
  const env: Record<string, string> = {
    HOME: home,
    USER: username,
    LOGNAME: username,
    SHELL: shell,
    TERM: 'xterm-256color',
    COLORTERM: 'truecolor',
    LANG: 'C.UTF-8',
    PATH: `${local}/bin:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin`,
  }

  if (!account) return { file: shell, args: ['-l'], env, cwd }

  env.NPM_CONFIG_PREFIX = local
  env.PYTHONUSERBASE = local
  env.PIP_BREAK_SYSTEM_PACKAGES = '1'

  let command = [shell, '-l']
  if (sandbox === 'bwrap') {
    command = [
      'bwrap', '--die-with-parent', '--unshare-pid', '--unshare-ipc', '--unshare-uts',
      '--ro-bind', '/usr', '/usr', '--ro-bind', '/etc', '/etc',
      '--ro-bind-try', '/run/systemd/resolve', '/run/systemd/resolve',
      '--symlink', 'usr/bin', '/bin', '--symlink', 'usr/sbin', '/sbin',
      '--symlink', 'usr/lib', '/lib', '--symlink', 'usr/lib64', '/lib64',
      '--proc', '/proc', '--dev', '/dev', '--tmpfs', '/tmp',
      '--bind', home, home, '--chdir', cwd,
      '--', ...command,
    ]
  }

  return {
    file: 'prlimit',
    args: [
      `--nproc=${maxProcesses}`, '--',
      'setpriv', `--reuid=${account.uid}`, `--regid=${account.gid}`,
      '--clear-groups', '--no-new-privs',
      '--', ...command,
    ],
    env,
    cwd,
  }
}

function buildWindowsLaunch({
  username,
  home,
  cwd,
  shell,
}: Pick<LaunchParams, 'username' | 'home' | 'cwd' | 'shell'>) {
  const systemRoot = process.env.SystemRoot ?? 'C:\\Windows'
  const programFiles = process.env.ProgramFiles ?? 'C:\\Program Files'
  const programFilesX86 =
    process.env['ProgramFiles(x86)'] ?? 'C:\\Program Files (x86)'
  const systemDrive = process.env.SystemDrive ?? 'C:'

  const pathDirs = [
    `${home}\\.local\\bin`,
    `${home}\\AppData\\Local\\Programs\\Microsoft VS Code\\bin`,
    `${systemRoot}\\System32`,
    systemRoot,
    `${systemRoot}\\System32\\Wbem`,
    `${systemRoot}\\System32\\WindowsPowerShell\\v1.0`,
    `${programFiles}\\PowerShell\\7`,
    programFiles,
    programFilesX86,
  ]
  const pathEnv = pathDirs.join(';')

  // Проверяем, что shell реально существует и находим полный путь —
  // иначе node-pty на Windows опять упадёт с "File not found: "
  const resolved = resolveWindowsExecutable(shell, pathEnv)
  if (!resolved) {
    throw new Error(
      `Исполняемый файл терминала не найден: "${shell}". ` +
        `Проверьте config.terminal.shell (например, "powershell.exe" или "cmd.exe") и PATH.`
    )
  }

  const env: Record<string, string> = {
    // Windows-специфичные
    USERPROFILE: home,
    HOMEDRIVE: home.slice(0, 2),
    HOMEPATH: home.slice(2),
    USERNAME: username,
    COMSPEC: `${systemRoot}\\System32\\cmd.exe`,
    SystemRoot: systemRoot,
    SystemDrive: systemDrive,
    windir: systemRoot,
    PATHEXT: process.env.PATHEXT ?? '.COM;.EXE;.BAT;.CMD;.VBS;.VBE;.JS;.JSE;.WSF;.WSH;.MSC',
    PATH: pathEnv,
    TEMP: `${home}\\AppData\\Local\\Temp`,
    TMP: `${home}\\AppData\\Local\\Temp`,

    // Только для удобства программ, читающих POSIX-переменные
    HOME: home,
    USER: username,
    LOGNAME: username,
    SHELL: resolved,
    TERM: 'xterm-256color',
    COLORTERM: 'truecolor',
  }

  // Аргументы по типу shell
  const lower = resolved.toLowerCase()
  let args: string[] = []
  if (lower.endsWith('powershell.exe') || lower.endsWith('pwsh.exe')) {
    args = ['-NoLogo', '-NoExit']
  } else if (lower.endsWith('cmd.exe')) {
    args = ['/Q']
  } else if (lower.endsWith('bash.exe')) {
    // Git Bash / WSL bash
    args = ['-l']
  }

  return { file: resolved, args, env, cwd }
}