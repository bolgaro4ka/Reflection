# Сервер web-ОС

## Установка
Нужны Node.js 22+, Linux и компилятор для node-pty (`apt install build-essential python3`).

```bash
npm i @nestjs/typeorm typeorm better-sqlite3 @nestjs/jwt @nestjs/websockets @nestjs/platform-socket.io socket.io node-pty class-validator class-transformer
npm i -D @types/express
cp .env.example .env   # заполните JWT_SECRET и ADMIN_PASSWORD
```

В `nest-cli.json` добавьте копирование помощника в сборку:

```json
"compilerOptions": { "assets": ["**/*.cjs"], "watchAssets": true }
```

`synchronize` и декораторы требуют `experimentalDecorators` и `emitDecoratorMetadata` в tsconfig (в проектах Nest уже включены).

## Режимы
| | ISOLATION=none | ISOLATION=linux |
|---|---|---|
| Запуск от | обычного пользователя | root |
| Файлы user | проверка путей в коде | проверка путей и права ядра |
| Терминал user | выключен | от своего Linux-аккаунта |
| Терминал admin | от пользователя сервера | root |

Для `linux`: `DATA_DIR=/srv/webos`, Node установлен системно (не через nvm в /root), есть `useradd`, `setpriv`, `prlimit`, `pkill`.

Без `TERMINAL_SANDBOX=bwrap` пользователь в терминале не может читать чужие домашние папки и менять систему, но видит общедоступные файлы (`/etc`, `/var` и т.п.), как любой Linux-пользователь. С `bwrap` видны только программы, `/etc` и своя папка.

Свои библиотеки пользователя: `npm i -g`, `pip install` ставят в `~/.local`, также работает `python3 -m venv`. `apt` недоступен.

## HTTP API (префикс /api, заголовок `Authorization: Bearer <token>`)
| Метод и путь | Тело / query | Действие |
|---|---|---|
| POST /auth/login | username, password | token, user, settings |
| GET /auth/me | | user, settings |
| POST /auth/logout | | отозвать все токены |
| PATCH /auth/password | password | сменить пароль (нужен повторный вход) |
| GET, POST /users | username, password, role | только admin |
| PATCH /users/:id/password, DELETE /users/:id | | только admin |
| GET /files | path | список папки |
| GET /files/stat | path | сведения |
| POST /files/folder, /files/file | path | создать |
| GET /files/content | path | открыть текст (до 5 МБ) |
| PUT /files/content | path, content, expectedMtime? | сохранить |
| PATCH /files/rename | path, to | переименовать, переместить |
| POST /files/copy | path, to | копировать |
| DELETE /files | path, permanent? | в корзину или насовсем |
| PUT /files/upload | query path, overwrite?; тело — файл | загрузить |
| POST /files/ticket | path | ссылка на скачивание на 1 час |
| GET /files/download | ticket, inline=1? | скачать, поддерживает Range |
| GET /trash, POST /trash/:id/restore | | корзина |
| DELETE /trash, DELETE /trash/:id | | очистить |
| GET, PUT /settings | объект | .config/settings.json |

Всем `/files` можно передать `scope=system` (только admin): тогда `path` считается от `/`.

```ts
await fetch('/api/files/upload?path=/downloads/' + encodeURIComponent(file.name), {
  method: 'PUT',
  headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/octet-stream' },
  body: file,
});
```

## Терминал (socket.io, пространство /terminal)
На фронте: `npm i socket.io-client @xterm/xterm @xterm/addon-fit`.

```ts
const socket = io('http://localhost:3000/terminal', { auth: { token } });
const term = new Terminal({ cursorBlink: true });
const fit = new FitAddon();
term.loadAddon(fit);
term.open(element);
fit.fit();

let id: string;
// id сессии приходит раньше первого вывода
socket.emit('create', { cols: term.cols, rows: term.rows }, (res) => (id = res.id));
socket.on('output', (m) => {
  if (m.id !== id) return;
  // подтверждение обязательно, иначе сервер приостановит вывод
  term.write(m.data, () => socket.emit('ack', { id, chars: m.data.length }));
});
socket.on('exit', (m) => m.id === id && term.writeln('\r\n[процесс завершён]'));
term.onData((data) => socket.emit('input', { id, data }));
term.onResize(({ cols, rows }) => socket.emit('resize', { id, cols, rows }));
new ResizeObserver(() => fit.fit()).observe(element);
```

После перезагрузки страницы: `list` вернёт сессии, `attach { id }` отдаст `history` и продолжит вывод. `kill { id }` закрывает сессию. Без клиента сессия живёт 30 минут.

## Структура
- `auth/` вход, JWT, глобальный guard
- `users/` пользователи
- `system/accounts.service.ts` домашние папки и Linux-аккаунты
- `files/context.service.ts` кто и куда имеет доступ
- `files/fs-agent.cjs` все файловые операции, выполняются от uid пользователя
- `terminal/launch.ts` что запускается в терминале; `terminal.service.ts` сессии
- `settings/` настройки системы

## Перед выходом в сеть
Нужен HTTPS (обратный прокси с поддержкой WebSocket): без него пароли и токены идут открытым текстом. За прокси включите в Nest `trust proxy`, иначе ограничение попыток входа увидит один IP. Квот на диск и память нет.
