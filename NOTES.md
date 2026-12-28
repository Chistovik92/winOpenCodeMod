# Память проекта: совместимость с OpenCode 2.6.7 и запуск GUI

Все даты: 28.12.2026. Требование общения на русском языке сохраняется (`AGENTS.md`, `README.md`).

## 1. Итог: GUI работает в OpenCode Desktop 2.6.7

- Плагин портирован на GUI-контракт Psychoscript `1.23` (`@opencode/plugin 2.6.7`):
  `gui-experimental/plugin.toml`, `init.js`, `page.js`, `dialogs.js`, `common.js`,
  `locales/{en,ru}.json`. Удалены `src/gui.tsx`, `src/gui/*.tsx`, `vite.config.ts`.
- `package.json`: версия `2.6.7`, зависимость `@opencode/plugin ^2.6.7`, добавлен
  `scripts/check-gui.mjs` (23 проверки) и `exports["./gui-experimental"]: "./gui-experimental/plugin.toml"`.
  Без `exports` хост отдавал `404 No active plugin with a ./gui-experimental manifest: winopencodemod`.
- **Исправление, снявшее карточку ошибки страницы:**
  - `gui-experimental/page.js:2`: добавлены `DESC_TEXT`, `LINK_TEXT` в деструктуризацию `require("./common.js")`.
  - `gui-experimental/init.js`: в объект `services` добавлена функция `t` (ранее вместо неё
    передавался `rev`), из-за чего `page.js` падал с `TypeError: t is not a function at render`.
  - Диагностика текста исключения выполнена через временную обёртку `page.render` с
    `Console.Error` / `App.WriteDataFileAsync`; после нахождения причины обёртка удалена.
- `gui-experimental/plugin.toml`: `version = "0.4.2"`, `contract = "1.23"`,
  `capabilities = ["server-rpc"]`. Ограничение `os = ["windows"]` убрано (по контракту
  `os` опционально; плагин работает на всех платформах).
- `AGENTS.md`: по прямому указанию пользователя удалено правило о запрете правки файлов
  агентом; требование русского языка сохранено.

## 2. Проверки

- `npm.cmd run build` (`GUI CHECK OK: 23 checks passed`)
- `npm.cmd run typecheck`
- `npm.cmd run test:schema`
- `npm.cmd run smoke` (`SMOKE OK: 42 checks passed against @opencode/plugin 2.6.7`)
- В живой вкладке `http://127.0.0.1:28895/?settings=` страница **Settings → Провайдеры**
  отрисовывается полностью: кнопки «Добавить провайдер», «Импорт из файла», «Активировать»,
  «Получить модели», «Записать в opencode.jsonc», «Убрать жёсткий список моделей»,
  разделы «AI Star», «Пользовательские провайдеры», «Установленные провайдеры».
- Открываются диалоги «Пользовательский провайдер» и «Активация AI Star».
- Кнопка «Получить модели» вызывает RPC `aiStarUpdateModels` → `{"output":{"count":61}}`;
  обновление состояния `busy` работает без ошибок рендера.
- Кнопка «Импорт из файла» открывает нативный файловый диалог Windows (`CabinetWClass`)
  через `Workspace.PickFileAsync`; после отмены `busy` сбрасывается.

## 3. Локальная установка и диагностический прокси

- Desktop обновлён `2.5.1` → `2.6.7`; `/api/info` → `version: "2.6.7"`.
- `C:\Users\Chist\.config\opencode\opencode.json` / `opencode.jsonc`:
  `"plugins": ["E:/git/winOpenCodeMod"]`. `opencode plugin add` принимает только
  npm/Git-спецификаторы, локальную папку подключают через `plugins`.
- `/api/plugin` → `winopencodemod`, `source: {type: local, path: E:\git\winOpenCodeMod}`,
  `features: {server: true, rpc: true, gui: true}`, `state.status: active`.
- Для ручных API-запросов к `127.0.0.1:28894` работает Basic auth
  `opencode:<password из opencode service get password>`:
  ```powershell
  $exe = "$env:LOCALAPPDATA\Programs\@opencode-aidesktop\opencode-cli.exe"
  $p = & $exe service get password
  $basic = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes("opencode:$p"))
  $h = @{ Authorization = "Basic $basic" }
  Invoke-RestMethod -Uri 'http://127.0.0.1:28894/api/plugin/gui?id=winopencodemod&include=files' -Headers $h
  ```
- Диагностический прокси `C:\Users\Chist\AppData\Local\Temp\opencode\gui-proxy-28895-v2.js`
  (`28895 → 28896`) обходит расхождение upstream 2.6.7: запрос с `&revision=<hash>` возвращает
  200 без поля `files`, из-за чего клиент не собирает бандл. Прокси нормализует URL, шлёт
  `accept-encoding: identity`, декодирует gzip/deflate/br, подставляет стабильный `B` (SHA-256
  содержимого `gui-experimental/`) и возвращает 7 файлов. `B` в прокси необходимо обновлять
  и перезапускать процесс при каждом изменении файлов GUI; для стабильной работы без прокси
  требуется исправление серверного `/api/plugin/gui` в OpenCode 2.6.7.
- Диалог доверия принят; `rune.plugin_trust:srv:http://127.0.0.1:28895/winopencodemod`
  совпадает с хешем диска/бандла.
- RPC-конверт обязателен: `POST /api/rpc/winopencodemod/<method>` с `{"input":{}}`.
