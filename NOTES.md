# Память проекта: совместимость с OpenCode 2.6.7 и запуск GUI

Все даты: 28.12.2026. Требование общения на русском языке сохраняется (`AGENTS.md`, `README.md`).
Полный журнал расследования, проверенных фактов и опровергнутых гипотез — в `INVESTIGATION.md`.

## 1. Итог: GUI работает нативно в OpenCode Desktop 2.6.7

- Плагин портирован на GUI-контракт Psychoscript `1.23` (`@opencode/plugin 2.6.7`):
  `gui-experimental/plugin.toml`, `init.js`, `page.js`, `dialogs.js`, `common.js`,
  `locales/{en,ru}.json`. Удалены `src/gui.tsx`, `src/gui/*.tsx`, `vite.config.ts`.
- `package.json`: версия `2.6.7`, зависимость `@opencode/plugin ^2.6.7`, добавлен
  `scripts/check-gui.mjs` (24 проверки) и `exports["./gui-experimental"]: "./gui-experimental/plugin.toml"`.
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

- `npm.cmd run build` (`GUI CHECK OK: 24 checks passed`)
- `npm.cmd run typecheck`
- `npm.cmd run test:schema`
- `npm.cmd run smoke` (`SMOKE OK: 42 checks passed against @opencode/plugin 2.6.7`)
- Нативная вкладка `http://127.0.0.1:28894/?settings=` (прокси `28895` остановлен):
  страница **Settings → Провайдеры** полностью отрисовывается: кнопки «Добавить провайдер»,
  «Импорт из файла», «Активировать», «Получить модели», «Записать в opencode.jsonc»,
  «Убрать жёсткий список моделей», разделы «AI Star», «Пользовательские провайдеры»,
  «Установленные провайдеры».
- Открываются диалоги «Пользовательский провайдер» и «Активация AI Star».
- RPC `aiStarUpdateModels` → `200 {"output":{"count":61}}`; кнопка «Получить модели» показывает
  уведомление о результате без ошибок рендера.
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
  для версии `0.4.3`: `e316a2af86101add5da38bb6ad29c7e9d02ae1f956e14253c76bfe8bf6ac4ad1`;
  совпадает с `plugin_trust`.

### Диагностический прокси (НЕ часть релиза)

Прокси `28895` (`gui-proxy-28895-v2.js`) использовался только для diagnosis и **не требуется**
для работы. Он подменял `revision` на константу, принудительно выставлял `include=files`,
снимал `revision` из запроса, добавлял `x-opencode-build-mismatch: 0` и менял
`is_local_sidecar=false` (другой `ServerKey`), поэтому нативный путь через прокси не проверялся.
Текущее состояние: `28895`/`28896` остановлены, слушается только `28894`.

## 4. База для 0.4.4 (отложено до следующей сессии, релиз не публиковать)

- По указанию пользователя всё зафиксировано в git на базе `v0.4.3` (`abe471d`), версия не поднята.
- **Два пункта «Провайдеры» в настройках.** Скриншот «не работает» показывает встроенную страницу
  с описанием «Настройки провайдеров будут доступны здесь.» (`settings.providers.description`,
  `opencode-i18n/locales/official/ru.json:1300`), а не страницу плагина. Плагин регистрирует
  отдельную `Page::Plugin("winopencodemod-provider")` с тем же заголовком
  (`gui-experimental/init.js:141-155`); хост (`features/settings/src/shell.rs:69-88`) не заменяет
  встроенную `Page::Providers`. Контракт `1.23` разрешает `page: "general" | "servers"`, но не
  `"providers"` (`contract.json:162-165,2252-2262`). Варианты для 0.4.4: уникальный заголовок
  страницы/команды (например, «Провайдеры winOpenCodeMod») + явная инструкция в README и проверка
  в реальном окне Settings.
- **«Импорт из файла» нативно не открывает диалог** (`gui-experimental/page.js:224-264`,
  `Workspace.PickFileAsync`). При клике на `@e120` нет ни ошибок в консоли, ни `CabinetWClass`,
  `browser.dialog({action:"get"})` → `dialog:null`; через прокси `28895` диалог открывался.
  Цепочка хоста: `fs_net_adapter.rs:311` → `services/mod.rs:713` → `workspace.rs:640`
  (`is_window = self.vmx.half.kind == Kind::Window`) → `cx.rs:234` → `requests.rs:67` →
  `dispatch.rs:449 tx.open_files`. Требуется либо устранить причину, либо дать запасной путь
  ввода пути/содержимого. Полный разбор — `INVESTIGATION.md`, раздел 7.
- Диагностические артефакты (вне репозитория): `C:\Users\Chist\AppData\Local\Temp\opencode\`
  (`gui-proxy-28895-v2.js`, `desktop-restart.err`, `click_native.ps1`, `oc267\v267.zip`).
