# Память проекта: совместимость с OpenCode 2.6.7 и запуск GUI

Все даты: 28–29.12.2026. Требование общения на русском языке сохраняется (`AGENTS.md`, `README.md`).
Полный журнал расследования, проверенных фактов и опровергнутых гипотез — в `INVESTIGATION.md`.

## 1. Итог: GUI работает нативно в OpenCode Desktop 2.6.7

- Плагин портирован на GUI-контракт Psychoscript `1.23` (`@opencode/plugin 2.6.7`):
  `gui-experimental/plugin.toml`, `init.js`, `page.js`, `dialogs.js`, `common.js`,
  `locales/{en,ru}.json`. Удалены `src/gui.tsx`, `src/gui/*.tsx`, `vite.config.ts`.
- `package.json`: версия `2.6.7`, зависимость `@opencode/plugin ^2.6.7`, добавлен
  `scripts/check-gui.mjs` (28 проверок) и `exports["./gui-experimental"]: "./gui-experimental/plugin.toml"`.
  Без `exports` хост отдавал `404 No active plugin with a ./gui-experimental manifest: winopencodemod`.
- `gui-experimental/plugin.toml`: `version = "0.4.3"` (в `v0.4.2` было `0.4.2`), `contract = "1.23"`,
  `capabilities = ["server-rpc"]`. Ограничение `os = ["windows"]` убрано: `boot.rs:187` проверяет
  `m.os.is_empty() || m.os.contains(&here)`.
- Исправлен регресс коммита `6c8a571` / тега `v0.4.2`: в `services` файла `gui-experimental/init.js`
  возвращён `rev` рядом с `t`. Без `rev` падали 15 вызовов `s.rev.Fire()` в `dialogs.js` и `page.js:79,83`.
  `scripts/check-gui.mjs` теперь инстанцирует `init.js` в `node:vm` и проверяет обязательные ключи `services`.
- `AGENTS.md`: по прямому указанию пользователя удалено правило о запрете правки файлов
  агентом; требование русского языка сохранено.

## 2. Проверки

- `npm.cmd run build` (`GUI CHECK OK: 28 checks passed`)
- `npm.cmd run typecheck`
- `npm.cmd run test:schema`
- `npm.cmd run smoke` (`SMOKE OK: 42 checks passed against @opencode/plugin 2.6.7`)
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
  `https://opencode.ai/docs/providers/#custom`) во встроенной браузерной панели.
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
  для текущего состояния: `d44cc5d9bbabd81a6066480a449ed54a855bb06a31074b10f45ec8bb1fc59c39`;
  совпадает с `plugin_trust` и с бандлом `/api/plugin/gui?id=winopencodemod&include=files`.

### Диагностический прокси (НЕ часть релиза)

Прокси `28895` (`gui-proxy-28895-v2.js`) использовался только для diagnosis и **не требуется**
для работы. Он подменял `revision` на константу, принудительно выставлял `include=files`,
снимал `revision` из запроса, добавлял `x-opencode-build-mismatch: 0` и менял
`is_local_sidecar=false` (другой `ServerKey`), поэтому нативный путь через прокси не проверялся.
Текущее состояние: `28895`/`28896` остановлены, слушается только `28894`.

## 4. Итог работ (версия не поднята, релиз `0.4.4` не публиковался)

- По указанию пользователя `plugin.toml` остаётся на `version = "0.4.3"`, тег/release `0.4.4`
  не создавались; накопленные правки коммитятся и пушатся в `main`.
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
- **Ссылка на документацию работает нативно.** `ui.markdown` + `onLink` → `Links.Open({href})`
  открывает `https://opencode.ai/docs/providers/#custom` во встроенной браузерной панели
  при физическом клике (агентский `Input.*` сбрасывает `popup_credit`).
- **Исправления валидации и RPC:** `rpcResult(res)` в `init.js` читает `res.json.output`;
  `validateProvider`/`validateExternal` читают `model.id`/`header.key` из `Editor`,
  `blankModel`/`blankHeader` инициализируют строки (устранён `undefined.trim()`).
- **Сброс `aistar` отменён пользователем** — `aistar` не трогать.
- Диагностические артефакты (вне репозитория): `C:\Users\Chist\AppData\Local\Temp\opencode\`
  (`gui-proxy-28895-v2.js`, `desktop-restart.err`, `click_native.ps1`, `oc267\v267.zip`).
