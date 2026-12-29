# Память проекта: совместимость с OpenCode 2.7.0 и запуск GUI

Все даты: 28–29.12.2026. Требование общения на русском языке сохраняется (`AGENTS.md`, `README.md`).
Полный журнал расследования, проверенных фактов и опровергнутых гипотез — в `INVESTIGATION.md`.
Таблица соответствия версий OpenCode ↔ winOpenCodeMod — в `README.md` (раздел «Совместимость версий»).

## 1. Итог: GUI работает нативно в OpenCode Desktop 2.6.7 / 2.7.0

- Плагин портирован на GUI-контракт Psychoscript `1.23` (`@opencode/plugin 2.7.0`):
  `gui-experimental/plugin.toml`, `init.js`, `page.js`, `dialogs.js`, `common.js`,
  `locales/{en,ru}.json`. Удалены `src/gui.tsx`, `src/gui/*.tsx`, `vite.config.ts`.
- `package.json`: версия `2.7.0`, зависимость `@opencode/plugin ^2.7.0`, добавлен
  `scripts/check-gui.mjs` (30 проверок) и `exports["./gui-experimental"]: "./gui-experimental/plugin.toml"`.
  Без `exports` хост отдавал `404 No active plugin with a ./gui-experimental manifest: winopencodemod`.
- `gui-experimental/plugin.toml`: `version = "0.4.4"` (в `v0.4.3` было `0.4.3`), `contract = "1.23"`,
  `capabilities = ["server-rpc"]`. Ограничение `os = ["windows"]` убрано: `boot.rs:187` проверяет
  `m.os.is_empty() || m.os.contains(&here)`.
- Исправлен регресс коммита `6c8a571` / тега `v0.4.2`: в `services` файла `gui-experimental/init.js`
  возвращён `rev` рядом с `t`. Без `rev` падали 15 вызовов `s.rev.Fire()` в `dialogs.js` и `page.js:79,83`.
  `scripts/check-gui.mjs` теперь инстанцирует `init.js` в `node:vm` и проверяет обязательные ключи `services`.
- `AGENTS.md`: по прямому указанию пользователя удалено правило о запрете правки файлов
  агентом; требование русского языка сохранено.

## 2. Проверки

- `npm.cmd run build` (`GUI CHECK OK: 30 checks passed`)
- `npm.cmd run typecheck`
- `npm.cmd run test:schema`
- `npm.cmd run smoke` (`SMOKE OK: 42 checks passed against @opencode/plugin 2.7.0`)
- Нативная вкладка `http://127.0.0.1:28894/?settings=` (прокси `28895` остановлен):
  страница **Провайдеры winOpenCodeMod** / **winOpenCodeMod Providers** полностью отрисовывается:
  кнопки «Добавить провайдер», «Импорт из файла», «Активировать», «Получить модели»,
  «Записать в opencode.jsonc», «Убрать жёсткий список моделей», списки
  «Пользовательские/Установленные провайдеры» с «Редактировать»/«Удалить»/«Сбросить».
- Открываются диалоги «Пользовательский провайдер» и «Активация AI Star».
- RPC `aiStarUpdateModels` → `200 {"output":{"count":61}}`; `Server.RpcAsync` отдаёт
  `{output: ...}`, поэтому в GUI добавлен `rpcResult(res)` для чтения результата.
- Нативно подтверждены добавление, редактирование, удаление и импорт провайдеров
  (`Dialog.PromptAsync` как fallback для `Workspace.PickFileAsync`), а также открытие ссылки
  «документацию по провайдерам» (`ui.markdown` + `onLink` → `Links.Open`,
  `https://opencode.ai/docs/providers/#custom`) во встроенной браузерной панели (на `2.6.7`;
  в `2.7.0` место открытия задаёт `Settings → Browser → Open links in`).
- Проверка совместимости с `v2.7.0`: `contract.json` побайтово идентичен `2.6.7` (`1.23`),
  хост-файлы плагина не изменились, все 4 проверки проходят против SDK `2.7.0`
  (`INVESTIGATION.md`, раздел 9).
- Добавленные провайдеры видны во встроенной вкладке «Провайдеры» → «Подключённые провайдеры»;
  управление внутри хост-страницы ограничено contract `1.23` (`INVESTIGATION.md`, раздел 8).
- Тестовые провайдеры `demo1`/`impfix1` удалены; `aistar` не затронут
  (`baseURL=https://ai.starimg.ru/v1`, `modelCount=61`, `overridden=True`).
- Консоль вкладки чиста, в `desktop*.err` нет `sidecar GUI plugin sync failed` и ошибок VM.

## 3. Локальная установка и нативный запуск

- Desktop обновлён `2.5.1` → `2.6.7`; `/api/info` → `version: "2.6.7"`.
- `C:\Users\Chist\.config\opencode\opencode.jsonc`: `"plugins": ["E:/git/winOpenCodeMod"]`.
  `opencode plugin add` принимает только npm/Git-спецификаторы, локальную папку подключают через `plugins`.
- `/api/plugin` → `winopencodemod`, `source: {type: local, path: E:\git\winOpenCodeMod}`,
  `features: {server: true, rpc: true, gui: true}`, `state.status: active`.
- При `include_files=false` нативный сидкар читает `gui-experimental/` напрямую с диска
  (`read_package_folder`, `sidecar/fetch.rs:539-543,576-606`), `record_key` = `winopencodemod`.
- При первом запуске (и при каждом изменении файлов GUI, меняющем content hash) Desktop показывает
  диалог «Включить плагин «winOpenCodeMod»?» (Package, `server-rpc`). После нажатия «Включить»
  `plugins: record saving/saved: winopencodemod enabled=true trusted=<hash>` попадает в лог,
  а `plugin_trust` в БД обновляется; страница и диалоги начинают работать.

### Прямые запросы к локальному сервису

Пароль не хардкодить: `opencode-cli.exe service get password`. Basic auth
`opencode:<password>`, заголовок `Accept-Encoding: identity`:

```powershell
$exe = "$env:LOCALAPPDATA\Programs\@opencode-aidesktop\opencode-cli.exe"
$p = & $exe service get password
$basic = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes("opencode:$p"))
$h = @{ Authorization = "Basic $basic" }
Invoke-RestMethod -Uri 'http://127.0.0.1:28894/api/plugin/gui?id=winopencodemod&include=files' -Headers $h
```

RPC: `POST /api/rpc/winopencodemod/<method>`; `{"input":{}}` допустим, но не обязателен
(`RpcInput = Struct({ input: optional(Schema.Unknown) })`).

### Revision и хеш доверия

- `GET /api/plugin/gui?id=winopencodemod` → базовый `revision`;
  `GET ...&include=files` → производный `sha256(JSON.stringify([base_revision, files]))`
  (`core/src/plugin.ts:68`, `ensure_ascii=False`, `separators=(',',':')`).
  Ответ `200` без `files` на `&include=files&revision=<производный>` — штатный conditional-ответ
  (`core/src/plugin.ts:69`), не баг.
- Content hash папки `gui-experimental` (`rel + "\0" + bytes + "\0"`, отсортировано по rel)
  для `0.4.4` (до принятия нового диалога доверия на живом `2.6.7` в `plugin_trust` ещё
  `d44cc5d9bbabd81a6066480a449ed54a855bb06a31074b10f45ec8bb1fc59c39`):
  `3d425e51d1210337d0657597941b8e314aaa80dee93f30a7758468248c8b235f`.

### Диагностический прокси (НЕ часть релиза)

Прокси `28895` (`gui-proxy-28895-v2.js`) использовался только для diagnosis и **не требуется**
для работы. Он подменял `revision` на константу, принудительно выставлял `include=files`,
снимал `revision` из запроса, добавлял `x-opencode-build-mismatch: 0` и менял
`is_local_sidecar=false` (другой `ServerKey`), поэтому нативный путь через прокси не проверялся.
Текущее состояние: `28895`/`28896` остановлены, слушается только `28894`.

## 4. Итог работ (релиз `v0.4.4` для OpenCode `2.7.0`)

- `plugin.toml` → `version = "0.4.4"`, `package.json` → `version = "2.7.0"`,
  `@opencode/plugin ^2.7.0`; тег и GitHub release `v0.4.4` созданы.
- Таблица соответствия версий (какую версию мода ставить на какую версию OpenCode) —
  в `README.md`, раздел «Совместимость версий»; разбор проверки `2.7.0` — `INVESTIGATION.md`,
  раздел 9.
- **Уникальный заголовок страницы.** Вместо дублирующего «Провайдеры» страница плагина называется
  «Провайдеры winOpenCodeMod» / «winOpenCodeMod Providers» (`gui-experimental/locales/{ru,en}.json`,
  `plugin.toml`), добавлены отдельные `entryTitle`/`commandTitle`. Встроенная `Page::Providers`
  не перехватывается: `HostSettingsPage` = `general`/`servers` (`contract.json:162-165`),
  `providers_page_frame` (`view.rs:249`) не вызывает `plugin_sections_for_page`.
  Управление (список/изменение/удаление) доступно на странице плагина, а добавленные провайдеры
  видны в «Подключённых провайдерах» встроенной вкладки. Подробности — `INVESTIGATION.md`, раздел 8.
- **«Импорт из файла» работает нативно.** При `null` от `Workspace.PickFileAsync` используется
  запасной нативный `Dialog.PromptAsync` (ввод полного пути); `importProviders` принимает
  `paths` или `path` (`src/index.ts`, `src/rpc.ts`). Нативно импортирован `providers-import-fix.json`.
- **Ссылка на документацию.** `ui.markdown` + `onLink` → `Links.Open({href})` открывает
  `https://opencode.ai/docs/providers/#custom` при физическом клике (агентский `Input.*`
  сбрасывает `popup_credit`). В `2.7.0` хост переключил `Links.Open` на `LinkOpen::Click`:
  место открытия задаёт настройка `Settings → Browser → Open links in` (по умолчанию
  системный браузер, Shift инвертирует). Принудительная встроенная панель потребовала бы
  capability `embeds`, поэтому оставлен `Links.Open` без эскалации прав.
- **Исправления валидации и RPC:** `rpcResult(res)` в `init.js` читает `res.json.output`;
  `validateProvider`/`validateExternal` читают `model.id`/`header.key` из `Editor`,
  `blankModel`/`blankHeader` инициализируют строки (устранён `undefined.trim()`).
- **Сброс `aistar` отменён пользователем** — `aistar` не трогать.
- Диагностические артефакты (вне репозитория): `C:\Users\Chist\AppData\Local\Temp\opencode\`
  (`gui-proxy-28895-v2.js`, `desktop-restart.err`, `click_native.ps1`, `oc267\v267.zip`, `oc270\v270.tar.gz`).
