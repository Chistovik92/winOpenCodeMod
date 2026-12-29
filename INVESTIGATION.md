# Расследование: нативная работа GUI в OpenCode Desktop 2.6.7

Журнал шагов, проверенных фактов, верных и опровергнутых гипотез.
Цель: GUI плагина `winOpenCodeMod` работает в OpenCode Desktop `2.6.7` нативно, **без диагностического прокси `28895`**.

Итог: **достигнуто**. Нативная вкладка `http://127.0.0.1:28894/?settings=` (прокси остановлен,
слушается только `28894`) показывает страницу **Провайдеры winOpenCodeMod**, открываются диалоги
«Пользовательский провайдер» и «Активация AI Star», RPC-вызовы работают, `plugin_trust` обновляется
нативным сидкаром при каждом изменении файлов GUI. Нативно подтверждены добавление, редактирование,
удаление и импорт провайдеров, а также открытие ссылки «документацию по провайдерам». Добавленные
провайдеры видны во встроенной вкладке «Провайдеры» («Подключённые провайдеры»), но управление
внутри хост-страницы ограничено contract `1.23` (раздел 8). Совместимость с **OpenCode v2.7.0**
проверена по исходникам и прогону всех проверок плагина против SDK `2.7.0` (раздел 9).

---

## 1. Исходные и наблюдаемые факты

- Desktop обновлён `2.5.1` → `2.6.7`; контракт GUI перешёл с `1.19` на `1.23`.
- `C:\Users\Chist\.config\opencode\opencode.jsonc`: `"plugins": ["E:/git/winOpenCodeMod"]`
  (в `opencode.json` совпадений нет; подтверждено `Select-String` по обоим файлам).
- `package.json`: `"version": "2.6.7"`, добавлен `exports["./gui-experimental"]: "./gui-experimental/plugin.toml"`.
  Без `exports` `resolveGui` (`packages/plugin/src/host.ts:119-127`) для локального каталога ищет
  `plugin.toml` только в корне плагина и отдаёт
  `404 {"_tag":"PluginNotFoundError","message":"No active plugin with a ./gui-experimental manifest: winopencodemod"}`
  (`packages/server/src/handlers/plugin.ts:26`).
- `gui-experimental/plugin.toml`: `version = "0.4.3"` (был `0.4.2` в релизе `v0.4.2`),
  `contract = "1.23"`, `capabilities = ["server-rpc"]`; удалён `os = ["windows"]`.
  Проверка `runs_here` в `crates/opencode-plugin-runtime/src/boot.rs:187`:
  `m.os.is_empty() || m.os.contains(&here)` — пустой `os` разрешает все платформы.
  (`boot.rs:177` — объявление функции, не проверка.)
- Живой сервис: `C:\Users\Chist\.local\state\opencode\service.json` → `http://127.0.0.1:28894`,
  `version 2.6.7`, `pid 31688`, cmdline `opencode-cli.exe serve --service`.
  Desktop: `opencode-desktop.exe --plugin-hot`, PID `34596`.
  В момент финальной проверки слушается **только** `127.0.0.1:28894`; `28895`/`28896` свободны.
  Пароль нужно брать через `opencode-cli.exe service get password`, не хардкодить.
  Basic auth `Authorization: Basic <base64("opencode:$p")>`, `Accept-Encoding: identity`.
- `/api/plugin` → `200`, 119 плагинов; `winopencodemod` найден при `directory=None`, `C%3A%2FUsers%2FChist`,
  `E%3A%2Fgit%2FwinOpenCodeMod` с
  `{"source":{"type":"local","path":"E:\\git\\winOpenCodeMod"},"features":{"server":true,"rpc":true,"gui":true},"state":{"status":"active"}}`.
- `/api/plugin/gui?id=winopencodemod` → `200`, 7 файлов (`common.js`, `dialogs.js`, `init.js`,
  `locales/en.json`, `locales/ru.json`, `page.js`, `plugin.toml`) байт-в-байт совпадают с диском.
- RPC: `POST /api/rpc/winopencodemod/<method>`; `RpcInput = Struct({ input: optional(Schema.Unknown) })`
  (`packages/protocol/src/groups/rpc.ts:7,14-18`), поэтому `{"input":{}}` **не обязателен** — `{}` работает так же.
  Пример: `aiStarUpdateModels` → `200 {"output":{"count":61}}`; `list` → список провайдеров;
  несуществующий метод → `400 rpc.method_not_found`.
- Живая БД Desktop: `C:\Users\Chist\AppData\Roaming\rune-opencode.stable\opencode.sqlite`
  (копировать вместе с `-wal`/`-shm`), таблицы `plugin` (0 строк), `plugin_trust`, `state`, `window_state`.
  `rune.outbox.sidecar_url = [28894,4096]`, `home.selection.server = "sidecar"`.
- `desktop*.err`: нет `plugins: sidecar GUI plugin sync failed`, нет `NoLocalSidecar`,
  нет `Package ... conflicts`, нет ошибок trust/adopt. Есть только `net-trust`,
  `plugins: goal sleeps again (nothing shows it)`, `(cold while active)`,
  `browser engine: 158.0.7.76 is current`, `last-exit: previous session recorded Interrupted ...`,
  `notifications: ai.opencode.desktop (Installed)`.

---

## 2. Нативная цепочка OpenCode Desktop 2.6.7 (по исходникам `v267.zip`)

Исходники: `C:\Users\Chist\AppData\Local\Temp\opencode\oc267\v267.zip` (префикс `opencode-2.6.7/`).

1. `StartFetch` (`packages/desktop/apps/desktop/src/plugin_host/runtime/sidecar.rs:509`) →
   `fetch_on_worker` (`sidecar/fetch.rs:365`) → `ApplyDiff` → `apply_complete_snapshot` (`sidecar.rs:559`) →
   `reconcile_window_packages` (`sidecar.rs:468-489`, `reconcile.rs:14`) → `adopt_package` →
   `boot::adopt_one` (`features/plugin-boot/src/core.rs:644`) → `CommitAdopted` (`core.rs:700`, `boot/adapter.rs:665`).
2. Нативный путь: `include_files = !resolved.is_local_sidecar || cfg!(target_arch = "wasm32")` (`sidecar.rs:514`),
   `resolved.is_local_sidecar = is_local && server.is_local() && !wasm32` (`sources_host/adapter.rs:74`),
   `managed = resolved.is_local_sidecar && (env.is_managed_sidecar)()` (`sidecar.rs:527`),
   `retry_idx = if managed { 0 } else { EMPTY_INVENTORY_DELAYS_MS.len() }` (`sidecar/fetch.rs:367`;
   задержки `[100, 200, 400, 800, 1_600]`), `known_rev` заполняется только при `include_files` (`fetch.rs:431`).
   `crates/opencode-kit/src/client/plugins.rs:190-196` добавляет `&include=files` и `&revision=` **только** при `include_files`.
   **В текущем запуске слот локального сидкара активен**: `has_local_server_slot() = true`, `managed() = true`.
   Прошлая запись «`false`» в журнале была ошибкой перепутанных знаков при отклонённой гипотезе `--server`.
3. При `include_files=false` нативный сидкар вызывает `read_package_folder` (`sidecar/fetch.rs:539-543, 576-606`)
   и читает папку плагина напрямую с диска, не выставляя `found.server` → `record_key` = bare `"winopencodemod"`
   (`crates/opencode-plugin-runtime/src/sources/memory.rs:18-23`).
4. `sidecar_gui.rs`: state machine `Unstarted`/`Unavailable`/`Fetching`/`Synced`/`RetryWait`/`Failed`/`ResyncQueued`,
   `MAX_RETRIES = 4`, задержки `1s/2s/4s/8s`; `needs_poll` (`sidecar_gui.rs:166-180`).
   `plugin.updated` (`session/events/react.rs:488-498` → `on_invalidate` + `on_sidecar_plugins_updated` →
   `request_resync` `sidecar.rs:243-251`) переводит любое состояние в `ResyncQueued` (`sidecar_gui.rs:528-532`).
   Сервер эмитит `plugin.updated` при изменении GUI-файла (`core/src/plugin/module.ts:230-233`).
5. Гейки запуска:
   - `has_pending_work`/`poll_window` возвращают `false` без `window_ready_for_packages()` (`sidecar.rs:185,350`),
     где `plugins.boot.folders_read() && !plugins.boot.has_higher_priority_later() && plugins.records_known`
     (`sources_host/adapter.rs:209-214`);
   - `check_zero_vm_quiescent` (`lifecycle.rs:388`, `quiescence.rs:18-25,159-179`) включает `!Q::SidecarHasPendingWork`
     (`dormant/adapter.rs:490`), поэтому pending work **не** блокирует `PollSidecar` (`lifecycle.rs:393`);
   - `B::PollSidecar(tx) => sidecar::poll_window(self, tx)` (`lifecycle/adapter.rs:414`),
     `Life::step` (`crates/opencode-plugin-runtime/src/machines.rs:93-107`),
     `drive_host` (`lifecycle.rs:55-75`), `step_life` (`lifecycle/adapter.rs:487-493`).
6. Файл отложенной загрузки папок: `packages/desktop/features/plugin-boot/src/deferred.rs:695-730`
   (`finish_read_folders_precompiled`), а не `apps/desktop/src/plugin_host/runtime/boot/deferred.rs`.
7. `Trust::at_launch` (`crates/opencode-plugin-runtime/src/machines.rs:218-224`):
   `(false,_) => NotNeeded`, `(true,Some(s)) if s==hash => Granted`, иначе `Unknown` → `LifeEvent::NeedTrust` (`core.rs:695`).
   `save_record` (`apps/.../boot/adapter.rs:85-115`) пишет `PluginRecord { enabled, trusted }` под ключом `record_key(id)`.
8. `window_state`: 1 строка `0f9126a9-7591-459d-83bc-da60ba147832`.
   `state`: `plugins.contributions` (`version 4`, 18 built-in), `rune.launch.catalog`, `rune.launch.list` (18 проектов),
   `opencode.global.dat`, `opencode.settings`, `opencode.window.0f9126a9-...`, `plugin.browser`, `plugin.review`,
   `plugin.updater`, `rune.copies`, `rune.dev`, `rune.search`.
9. Изолированный `--plugin-index --plugin-dir E:\git\winOpenCodeMod\gui-experimental --snap`
   с `RUNE_DIRS_ROOT=...\plugin-index-root2` (exit=0):
   `plugin index: plugin: winopencodemod 0.4.2 (contract 1.23, Dev, On)`,
   `command: winopencodemod.providers Providers [] section None`,
   `settings search: winOpenCodeMod ... Add provider (settings-providers-add)`.
   На реальном профиле без `RUNE_DIRS_ROOT` индекс показывает только 18 built-in, ошибок нет.

---

## 3. Регресс `rev` и исправление

- Коммит `6c8a571` / тег `v0.4.2` заменил `rev,` на `t,` в `services` файла `gui-experimental/init.js`.
  `git show 6c8a571:gui-experimental/init.js` это подтверждает.
- `dialogs.js` содержит 15 вызовов `s.rev.Fire()`, `page.js:79,83` тоже; без `rev` возникает
  `TypeError: Cannot read properties of undefined (reading 'Fire')`.
- Возвращено `rev,` рядом с `t,` в `services` (`init.js`, 5993 байта).
- `scripts/check-gui.mjs`: добавлена инстанциация `init.js` в `node:vm` + проверка ключей `services`,
  требуемых `page.js`/`dialogs.js` (после моков `editor.Changed.Connect`, `I18n.T`).
  Итог: `GUI CHECK OK: 30 checks passed`.
- Все проверки зелёные: `npm.cmd run build` (30 checks), `npm.cmd run typecheck`,
  `npm.cmd run test:schema` (`Decode Provider.Info OK`, `Decode Model.Info OK`),
  `npm.cmd run smoke` (`SMOKE OK: 42 checks passed against @opencode/plugin 2.6.7`).

### Revision и хеш доверия (актуальные значения)

- `GET /api/plugin/gui?id=winopencodemod` (без `include=files`) возвращает базовый `revision`;
  `GET ...&include=files` — производный. Связь (`core/src/plugin.ts:68`):
  `revision_with_files = sha256(JSON.stringify([revision_without_files, files]))`
  (`ensure_ascii=False`, `separators=(',',':')`). Подтверждено 3/3 итераций подагентом.
- **`200` без `files` на `&include=files&revision=<произведённый>` — ожидаемое поведение, не баг upstream**:
  `core/src/plugin.ts:69` намеренно опускает `files` при `options.revision === revision`;
  клиент передаёт `known_rev` только из кеша (`sidecar/fetch.rs:431`).
  Прежняя гипотеза «баг upstream 2.6.7» опровергнута; расхождения были следствием ошибки подстановки
  и подсчёта символов вместо байтов.
- История базового `revision`:
  - `ba240193be3e37d00c48dd156f4508cac8cce52b3a32474766b40bb695ccc881` (до правки `init.js`),
    производный `15ab7db2d2dc036232e1551fe6eab668434cd084d9340fa37d4e215ec8027ddf`;
  - `2dbc45b25f8b3ae08ae74157e2cbe51707ac12c528eadabdb9141364f74cf835` (после возврата `rev`),
    производный `54d0da179bc2a0bc34f4b530390efb59e3562d653cdb4419688fe1f18ccc40d4`;
  - `e71ffe4dc606aa45d2f781bbcda29036516aeda8f05a68657ce47da239c03900` (после `version = "0.4.3"`),
    производный `a8ab8f9033f9555a6cd5b5118eeaebe48debf9af69bf92d85f17956aedd1d32a`.
- Content hash папки `gui-experimental` (рекурсивно, `rel + "\0" + bytes + "\0"`, отсортировано по rel):
  - `29afd51b76f6959d23bf4cb0c17ba9103ddf711fa2f7b8f4cb0bc87c3be8bc2b` (до возврата `rev`),
  - `fcbeba0fdd69281e58a5aa1cd88ab5b3a7a23f979276b30f182c49397560518c` (после возврата `rev`),
  - `e316a2af86101add5da38bb6ad29c7e9d02ae1f956e14253c76bfe8bf6ac4ad1` (после `0.4.3`),
  - `d44cc5d9bbabd81a6066480a449ed54a855bb06a31074b10f45ec8bb1fc59c39` (после уникального
    заголовка, нативной ссылки документации, `rpcResult` и fallback «Импорт из файла»),
  - `3d425e51d1210337d0657597941b8e314aaa80dee93f30a7758468248c8b235f` (текущий, `0.4.4` для `2.7.0`).
- Нативный adopt подтверждён в логе `desktop-restart.err`:
  `plugins: record saving/saved: winopencodemod enabled=true trusted=fcbeba0fdd69`, затем
  `plugins: record saving/saved: winopencodemod enabled=true trusted=e316a2af8610`;
  финально `plugin_trust` в живой БД обновлён до `d44cc5d9bbabd81a6066480a449ed54a855bb06a31074b10f45ec8bb1fc59c39`
  **без прокси**. Появляется диалог «Включить плагин «winOpenCodeMod»?» (Package, `server-rpc`),
  после «Включить» страница и диалоги становятся доступны; при смене hash диалог повторяется —
  это штатный механизм доверия.

---

## 4. Проверка через прокси (диагностика, НЕ релиз)

Через прокси `28895` на бандле `0.4.2` (до регресса `rev`) GUI полностью работал:
«Провайдеры», диалоги «Пользовательский провайдер» / «Активация AI Star»,
RPC `aiStarUpdateModels` → `{"output":{"count":61}}`, «Импорт из файла» открывает `CabinetWClass`.
Прокси менял **и** протокол (`include=files`, снимал `revision`, подставлял константу
`5e37d996...`, `x-opencode-build-mismatch: 0`), **и** `is_local_sidecar=false` (отдельный `ServerKey`),
поэтому нативный путь через прокси не проверялся. **Прокси не является обязательным** (гипотеза #15 опровергнута).
Единственное наблюдаемое отличие прокси от нативного пути — «Импорт из файла»
(`Workspace.PickFileAsync`): через прокси диалог открывался, нативно `PickFileAsync`
иногда разрешался в `null`, поэтому добавлен запасной нативный `Dialog.PromptAsync`
(раздел 7).

### Почему контрибуции не появляются в `/api/plugin` и `plugins.contributions`

Дополнительный аудит `quiescence`/`poll_window` по исходникам 2.6.7 объясняет наблюдаемую картину:

- `poll_host` (`lifecycle.rs:388-393`) вызывает `sync_poll | B::PollSidecar(tx)` — не-короткое `|`,
  поэтому `PollSidecar` выполняется всегда, если квиесценция не сработала. `check_zero_vm_quiescent`
  включает `!HostQuery::SidecarHasPendingWork` (`quiescence.rs:23`), а `SidecarHasPendingWork`
  (`dormant/adapter.rs:490`) = `sidecar::has_pending_work(app)`, который начинается с того же
  гейта `window_ready_for_packages()` (`sidecar.rs:185`). То есть неготовое окно обнуляет pending work
  и позволяет квиесценции закрепиться; при готовом окне `PollSidecar` не блокируется.
- Гейт `window_ready_for_packages()` (`sources_host/adapter.rs:209-214`):
  `folders_read() && !has_higher_priority_later() && records_known`.
  `records_known` выставляется только в `RefreshRecords` (`boot/adapter.rs:681-695`) после того,
  как `storage::plugin_records()` прочитает SQLite (stage B).
- `reconcile_window_packages` (`sidecar/reconcile.rs:54-61`) при `find_plugin_tier(&id) == None`
  вызывает `host.adopt_package(snap.into_found())` → `boot::adopt_one(..., record: None, ...)`.
  В `commit_adopted` (`boot/adapter.rs:312-353`) новый плагин всегда получает `Life::Discovered`,
  а ветка `dormant::doze` не срабатывает, потому что `record = None`.
- Контрибуции листятся только при `Life::running() || Life::Dormant`
  (`machines.rs:133-136`). После диалога доверия `first = LifeEvent::Load` →
  `spawn_plugin_script` (`lifecycle/start.rs:233-254`) → `A::DormantNoteStarted` →
  `RecordsEvent::Note` + `A::DormantSave` (`boot/adapter.rs:105-114`, логи
  `plugins: record saving/saved: winopencodemod ...`). Именно в этот момент появляется запись в
  `plugin_trust` и контрибуции в нативном inline-UI (`plugin_host/ui/view.rs:108-140`).
- Вкладка **Settings → Extensions → Plugins** (`features/settings/src/jobs.rs:317-322`) читает
  **серверный** `GET /api/plugin`, а не `app.plugins.list`. Поэтому отсутствие `winopencodemod` в
  `/api/plugin` и `plugins.contributions` (18 built-in) не противоречит работающему нативному UI
  плагина: это разные источники. При `record = None` и `NeedTrust`/`Disable`/`Refuse`/`StartFailed`
  контрибуции не листятся до принятия доверия и успешного старта.
- Диагностические флаги (не нужны для работы): `--no-plugins` полностью отключает сидкар,
  `--plugin-metrics` отключает `arm_zero_vm_quiescent`, `--plugin-index` печатает индекс
  контрибуций; ошибок VM в `plugin_host/runtime` в `eprintln!` не выводится — они идут в консоль
  плагина через `LifeEffect::Report` (`lifecycle.rs:70`).

### Финальная нативная проверка (без прокси, вкладка `28894`)

- **Settings → Провайдеры winOpenCodeMod** (уникальный заголовок: «Провайдеры winOpenCodeMod» /
  «winOpenCodeMod Providers», отдельные `entryTitle`/`commandTitle`); кнопки «Добавить провайдер»,
  «Импорт из файла», «Активировать», «Получить модели», «Записать в opencode.jsonc»,
  «Убрать жёсткий список моделей», разделы «AI Star», «Пользовательские провайдеры»,
  «Установленные провайдеры» с «Редактировать»/«Удалить»/«Сбросить».
- Диалог «Пользовательский провайдер» открывается; поля ID/имя/Base URL/API ключ/модели/заголовки на месте.
  Пустые `model.id`/`header.key` больше не вызывают `undefined.trim()`: `validateProvider` и
  `validateExternal` читают значения из `Editor`, а `blankModel`/`blankHeader` инициализируют строки.
- Диалог «Активация AI Star» открывается; поле «Код доступа», кнопки «Отмена»/«Активировать».
- Кнопка «Получить модели» вызывает RPC и показывает уведомление «Получено 0 моделей из AI Star»
  (при отсутствии AI Star в конфиге); напрямую `aiStarUpdateModels` → `200 {"output":{"count":61}}`.
- `Server.RpcAsync` возвращает `res.json = { output: <результат RPC> }`; введён `rpcResult(res)` в
  `init.js`, поэтому списки, статусы и счётчики читают `output`, а не весь конверт.
- Нативно подтверждены добавление (`Demo One`), редактирование (`Native Edit Fixed`), удаление
  (хост-диалог `[role="dialog"] aria-label="Удалить Native Edit Fixed?"`), «Импорт из файла»
  через `Dialog.PromptAsync` (`providers-import-fix.json` → `impfix1`, `/api/provider` с
  `activation:"enabled"`). Синтетические `demo1`/`impfix1` удалены; `aistar` не затронут
  (`baseURL=https://ai.starimg.ru/v1`, `modelCount=61`, `overridden=True`).
- Ссылка «документацию по провайдерам» (в обеих формах: на странице и в диалоге) переведена на
  `ui.markdown` + `onLink` → `s.Links.Open({ href: ... })`; физическим кликом нативно открыт
  `https://opencode.ai/docs/providers/#custom` во встроенной браузерной панели. Якорь `#custom`
  соответствует заголовку `## Custom`; `#custom-provider` не существует.
- Консоль вкладки чиста, ошибок VM/плагинов нет.

---

## 5. Сводная таблица гипотез (все проверенные)

| # | Гипотеза | Статус | Доказательство |
|---|----------|--------|----------------|
| 1 | `plugins` лежит в `opencode.jsonc`, а не `opencode.json` | ПОДТВЕРЖДЕНА | `Select-String` по обоим файлам; только `opencode.jsonc:4-5` |
| 2 | `exports["./gui-experimental"]` обязателен | ПОДТВЕРЖДЕНА | `host.ts:119-127`, `handlers/plugin.ts:26`; без него `404 PluginNotFoundError` |
| 3 | `os = ["windows"]` ограничивает платформу | ПОДТВЕРЖДЕНА (исправлено) | `boot.rs:187`: `m.os.is_empty() \|\| m.os.contains(&here)`; удалено из `plugin.toml` |
| 4 | Desktop `--server` / `OPENCODE_SERVER_URL` даст нативный sidecar | ОПРОВЕРГНУТА | слот локального сидкара активен: `has_local_server_slot() = true`, `managed() = true`; прошлые `false` — перепутанные знаки |
| 5 | `include_files = !resolved.is_local_sidecar \|\| wasm32` | ПОДТВЕРЖДЕНА | `sidecar.rs:514`, `client/plugins.rs:190-196` |
| 6 | `record_key` = bare `winopencodemod` при `include_files=false` | ПОДТВЕРЖДЕНА | `fetch.rs:576-606`, `sources/memory.rs:18-23`; `plugin_trust` хранит актуальный `d44cc5d9...` |
| 7 | `revision_with_files = sha256([base_revision, files])` | ПОДТВЕРЖДЕНА | `core/src/plugin.ts:68`, 3/3 итераций; `base.revision` меняется при правке файлов |
| 8 | `200` без `files` при совпадающем `revision` — баг upstream | ОПРОВЕРГНУТА | ожидаемое поведение `core/src/plugin.ts:69`; `known_rev` только из кеша (`fetch.rs:431`) |
| 9 | Хеш диска совпадает с бандлом и `plugin_trust` | ПОДТВЕРЖДЕНА | 7 файлов побайтово равны (с учётом CRLF); `d44cc5d9...` везде |
| 10 | Изолированный `--plugin-index --plugin-dir ... --snap` валиден; реальный профиль — только 18 built-in | ПОДТВЕРЖДЕНА | `plugin-index2.err:66-67,84` vs `plugin-index-real.err` |
| 11 | `plugins.contributions` version 4, 18 built-in; `plugin` пуста; `sidecar_url=[28894,4096]` | ПОДТВЕРЖДЕНА | снимок живой БД с `-wal`/`-shm` |
| 12 | `{"input":{}}` обязателен для RPC | ОПРОВЕРГНУТА | `rpc.ts:7,14-18`: `input: optional(Schema.Unknown)`; `{}` работает так же |
| 13 | Прокси `28895` остановлен, только `28894` слушается | ПОДТВЕРЖДЕНА | `Get-NetTCPConnection`, `Get-CimInstance` |
| 14 | В `desktop*.err` нет `sidecar GUI plugin sync failed` | ПОДТВЕРЖДЕНА | есть `record saving/saved` для `fcbeba0f...` и `e316a2af...` |
| 15 | Прокси `28895` — единственный способ работы GUI | ОПРОВЕРГНУТА | нативный `read_package_folder` + live UI на `28894` без прокси |
| 16 | Регресс `6c8a571` (`rev` → `t`) ломает диалоги | ПОДТВЕРЖДЕНА | `git show 6c8a571:gui-experimental/init.js`; 15 `s.rev.Fire()` |
| 17 | `managed=false` не делает ретраев пустого первого `/api/plugin` | ПОДТВЕРЖДЕНА (код) | `retry_idx = if managed { 0 } else { EMPTY_INVENTORY_DELAYS_MS.len() }` (`fetch.rs:367`) |
| 18 | `plugin.updated` инициирует resync | ПОДТВЕРЖДЕНА (код) | `session/events/react.rs:488-498` → `request_resync` → `ResyncQueued` (`sidecar_gui.rs:528-532`) |
| 19 | Quiescence обрывает `PollSidecar` | ОПРОВЕРГНУТА | `lifecycle.rs:393`: не-короткое `\|`; `SidecarHasPendingWork` снимает квиесценцию при pending work; гейт — `window_ready_for_packages()` |
| 20 | Принятый `Tier::Package` сразу виден в `/api/plugin` и `plugins.contributions` | ОПРОВЕРГНУТА | `commit_adopted` создаёт `Life::Discovered` без dormant-записи; контрибуции листятся только после `Started` → `DormantNoteStarted`; вкладка Extensions читает серверный `/api/plugin`, а не `app.plugins.list` |
| 21 | `Page::Providers` можно перехватить через `AddSettingsPage` в contract `1.23` | ОПРОВЕРГНУТА | `HostSettingsPage` = `general`/`servers` (`contract.json:162-165`); `surfaces.rs:490` `page_specs` фильтрует по `spec.page`; `providers_page_frame` (`view.rs:249`) не вызывает `plugin_sections_for_page` |
| 22 | `is_window == false` или `require_active_server` блокируют `Workspace.PickFileAsync` | ОПРОВЕРГНУТА | `check_server_scope` проходит при `origin=None`; `is_window` не объясняет закрытие диалога; нативный `PickFileAsync` возвращал `null` при подавленном системном диалоге, а не из-за этих флагов |
| 23 | «Потеря вложенных `input` в `Data::from_val`» ломает форму | ОПРОВЕРГНУТА | проблема была в `undefined.trim()` на пустых `model.id`/`header.key`; исправлено чтением из `Editor` в `validateProvider`/`validateExternal` и инициализацией строк в `blankModel`/`blankHeader` |
| 24 | DOM-кнопки оверлея не доставляют `onPress`; диалог доверия перехватывает клики | ОПРОВЕРГНУТА | `[data-rune-a11y]` имеет `pointer-events:none`; клики адресовать нативному Rune-слою; после принятия доверия все кнопки работают |
| 25 | `onPress` «Отправить» не срабатывает / `ConfirmAsync` не открывается | ОПРОВЕРГНУТА | нативные кнопки и хост-диалог удаления работают (`[role="dialog"] aria-label="Удалить Native Edit Fixed?"`) |
| 26 | `ui.rich onLink` срабатывает нативно | ОПРОВЕРГНУТА | хост-обработчик есть только у `ui.markdown` (`markdown.rs:262-278`); `ui.rich` `onLink` игнорируется |
| 27 | `System.OpenExternal` vs `Links.Open` различаются при блокировке popup | ПОДТВЕРЖДЕНА | `System.OpenExternal` подавляется CEF popup blocker; `Links.Open` (`ui_bindings.rs:415-435` → `dispatch.rs:347-354` → `links.rs:69`) открывает ссылку во встроенной панели. Важна физическая инъекция `HostMsg::Pointer`/`Key`: агентский `Input.*` сбрасывает `popup_credit` |
| 28 | Нативная кнопка «Импорт из файла» не работает без прокси | ОПРОВЕРГНУТА (обойдено) | `Workspace.PickFileAsync` может вернуть `null` при подавленном Win32-диалоге; добавлен fallback `Dialog.PromptAsync` с передачей `path`/`paths` в `importProviders` (`src/index.ts`, `src/rpc.ts`) |
| 29 | OpenCode `2.7.0` изменил GUI-контракт или серверное API плагина | ОПРОВЕРГНУТА | `contract.json` 2.7.0 побайтово равен 2.6.7 (`1.23`); `providers/view.rs`, `markdown.rs`, `ui_bindings.rs`, `workspace.rs`, `core/src/plugin.ts`, `protocol/src/groups/rpc.ts`, `server/src/handlers/{plugin,rpc}.ts` без изменений; прогон `build` (30), `typecheck`, `test:schema`, `smoke` (42) против SDK `2.7.0` зелёный (раздел 9) |
| 30 | `Links.Open` в `2.7.0` всегда открывает встроенную панель, как в `2.6.7` | ОПРОВЕРГНУТА (изменилось) | `links.rs:79` в `2.7.0`: `let open = if agent { Pane } else { Click }`; плагин всегда `in_tool = false` (`ui_bindings.rs:415`), поэтому место открытия задаёт `Settings → Browser → Open links in` (по умолчанию `false` → системный браузер, Shift инвертирует) |

### Аудит гипотез по хост-странице «Провайдеры» (дополнительно)

| # | Гипотеза | Статус | Доказательство |
|---|----------|--------|----------------|
| A | Список провайдеров во встроенной вкладке берётся из `/api/provider` | ПОДТВЕРЖДЕНА | `collect_provider_lists` (`view.rs:201`), `providers_page_frame` (`view.rs:249`) |
| B | `Page::Providers` поддерживает секции плагинов (`plugin_sections_for_page`) | ОПРОВЕРГНУТА | `providers_page_frame` не вызывает `plugin_sections_for_page`; `page_specs` (`surfaces.rs:490`) фильтрует по `general`/`servers` |
| C | Плагин может редактировать/удалять провайдеры через сервисы `Integration`/`Credential` | ОПРОВЕРГНУТА | этих сервисов нет в `contract.json` (`services`); `Secrets` изолирован в `opencode.plugin.<id>` |
| D | Провайдер, сохранённый плагином, виден в «Подключённых провайдерах» хост-страницы | ПОДТВЕРЖДЕНА | `Demo One` появился после добавления; `source()` (`view.rs:190`) отдаёт бейдж «Другое» при отсутствии `Integration` |

---

## 6. Состояние релиза

- Коммит `abe471d`, тег и GitHub release `v0.4.3` запушены; затем `2848865` (нативные правки GUI + документация).
- Нативная работа без прокси подтверждена на `0.4.3` и в последующих правках (диалог доверия принят,
  страница/диалоги/RPC/импорт/удаление/ссылка работают).
- Выпуск **`v0.4.4`** (`plugin.toml version = "0.4.4"`, `package.json version = "2.7.0"`,
  `@opencode/plugin ^2.7.0`): таргет **OpenCode Desktop 2.7.0**, GUI contract остаётся `1.23`.
  Тег и GitHub release `v0.4.4` созданы после всех проверок.

---

## 7. Разбор скриншота «не работает» (Setting → Провайдеры, устранено)

Скриншот пользователя показывал встроенную страницу «Провайдеры» с описанием
**«Настройки провайдеров будут доступны здесь.»** и списком встроенных провайдеров, а не
страницу плагина.

- Эта фраза — официальная строка `settings.providers.description`
  (`opencode-i18n/locales/official/ru.json:1300`), которую хост выводит в двух местах:
  `features/settings/src/pages/providers/view.rs:258` (встроенная страница `Page::Providers`)
  и `features/settings/src/pages/mod.rs:704` (`unavailable_page_meta`, когда выбранный сервер
  недоступен). У нашей страницы под тем же заголовком другое описание
  (`gui-experimental/locales/ru.json`: «Добавьте совместимый с OpenAI провайдер по базовому URL.»).
  Значит, был открыт **встроенный** пункт «Провайдеры», а не плагиновский.
- Причина путаницы: `ctx.AddSettingsPage({ id: "winopencodemod-provider", title: t("settings.providers.title"), ... })`
  (`gui-experimental/init.js`) регистрировал отдельную
  `Page::Plugin("winopencodemod-provider")` с тем же отображаемым именем «Провайдеры».
  Хост (`features/settings/src/shell.rs:69-88`) добавляет все `plugin_pages` отдельным пунктом
  в навигации; встроенная `Page::Providers` не заменяется и не переименовывается.
- **Устранено:** заголовок страницы изменён на «Провайдеры winOpenCodeMod» /
  «winOpenCodeMod Providers» (`gui-experimental/locales/{ru,en}.json`, `plugin.toml`),
  команда и пункт поиска настроек получили отдельные `commandTitle`/`entryTitle`.
  В меню настроек больше нет двух одинаковых пунктов «Провайдеры».
- **«Импорт из файла»:** нативный `Workspace.PickFileAsync`
  (`fs_net_adapter.rs:311` → `services/mod.rs:713` → `workspace.rs:640` → `cx.rs:234` →
  `requests.rs:67` → `dispatch.rs:449 tx.open_files`) в Desktop 2.6.7 может вернуть `null`
  при подавленном системном диалоге выбора. Добавлен запасной путь: `Dialog.PromptAsync`
  с вводом полного пути к JSON-файлу; `importProviders` принимает `paths` или `path`
  (`src/index.ts`, `src/rpc.ts`). Нативно импорт `providers-import-fix.json` подтверждён
  (`impfix1`, `/api/provider` с `activation:"enabled"`), после чего тестовый провайдер удалён.

## 8. Граница возможностей contract `1.23` для встроенной вкладки «Провайдеры»

Требование: список/изменение/удаление провайдеров **внутри** хост-страницы «Провайдеры» и
отображение добавленных через мод провайдеров во встроенной вкладке приложения.

- **Отображение: работает.** Провайдеры, сохранённые плагином через provider transform,
  появляются в `/api/provider` и во встроенной странице «Провайдеры» → «Подключённые провайдеры»
  (подтверждено на `Demo One`). `source()` (`providers/view.rs:190`) отдаёт бейдж «Другое»,
  так как у плагиновских провайдеров нет связанного `Integration`.
- **Управление внутри хост-страницы: недостижимо средствами contract `1.23`.**
  - `providers_page_frame` (`features/settings/src/pages/providers/view.rs:249`) строит список из
    `collect_provider_lists` (`view.rs:201`) и **не вызывает** `plugin_sections_for_page`.
  - `HostSettingsPage` (`crates/opencode-plugin-spec/contract.json:162-165`) допускает только
    `general` и `servers`; `page_specs` (`apps/desktop/src/plugin_host/ui/surfaces.rs:490`)
    фильтрует контрибуции по `spec.page`, поэтому «providers» в `AddSettingsPage` не существует.
  - Сервисов `Integration`/`Credential`/`Providers` в `contract.json` нет; `Secrets` изолирован
    в пространстве `opencode.plugin.<id>` и не даёт доступа к хост-списку провайдеров.
  - Альтернативы без правки Desktop отсутствуют: страница плагина не может ни встроить секцию
    в `Page::Providers`, ни заменить её обработчики, ни вызвать хост-действия редактирования/удаления.
- **Итог:** список, изменение и удаление выполняются на странице **Провайдеры winOpenCodeMod**
  (нативно подтверждены); добавленные провайдеры видны во встроенной вкладке «Провайдеры».
  Изменение хост-страницы требует правок Desktop 2.6.7/2.7.0 вне этого репозитория.

---

## 9. Совместимость с OpenCode v2.7.0 (база для `0.4.4`)

Релиз `v2.7.0` (`github.com/anomalyco/opencode`, 29.12.2026) проверен по исходникам
`opencode-2.7.0` и прогону всех проверок плагина против `@opencode/plugin 2.7.0` /
`@opencode/schema 2.7.0`.

- **GUI-контракт:** `packages/desktop/crates/opencode-plugin-spec/contract.json` в `2.7.0`
  **побайтово идентичен** `2.6.7`: `contract = "1.23"`, `HostSettingsPage = general|servers`,
  те же сервисы, UI-ноды, свойства, токены и иконки. Граница из раздела 8 сохраняется.
- **Хост-файлы без изменений:** `features/settings/src/pages/providers/view.rs`,
  `apps/desktop/src/plugin_host/ui/nodes/markdown.rs`,
  `apps/desktop/src/plugin_host/services/{ui_bindings,workspace,mod}.rs`,
  `apps/desktop/src/plugin_host/runtime/sidecar.rs`, `sidecar/fetch.rs`,
  `core/src/plugin.ts`, `core/src/plugin/gui.ts`, `protocol/src/groups/rpc.ts`,
  `server/src/handlers/{plugin,rpc}.ts`, `crates/opencode-plugin-runtime/src/sources/memory.rs`.
- **Серверное API:** в `packages/plugin` изменились только `package.json` (`2.7.0`), `host.ts`
  (канонизация symlink, исключение TUI-манифестов `contract 2.x`), `source*.ts`,
  `promise/adapter.ts`; `Plugin.define`, `ctx.storage`, `ctx.provider.transform`,
  `ctx.rpc.register`, `Provider.Info`, `Model.Info` не менялись.
- **Единственное поведенческое изменение для плагина:** `features/browser/src/links.rs:79` —
  `route_plugin_web_or_app_link` для не-tool вызовов (`Links.Open` из плагина) переключён с
  `LinkOpen::Pane` на `LinkOpen::Click`. Поскольку `ui_bindings.rs:415` вызывает его с
  `in_tool = false`, место открытия ссылки «документацию по провайдерам» в `2.7.0` определяет
  настройка `Settings → Browser → Open links in` (`browser_links_in_opencode`, по умолчанию
  `false` → системный браузер; включите **OpenCode** для встроенной панели, Shift инвертирует).
  Принудительно открыть во встроенной панели без capability `embeds` нельзя, а
  `Browser.OpenAsync` из окна настроек возвращает `null` при отсутствии routed session.
  Поэтому обработчик оставлен на `ui.markdown onLink` → `Links.Open` (без эскалации прав),
  а поведение зафиксировано в `README.md` и комментарии `gui-experimental/page.js`.
- **Исправления для `0.4.4`:** `gui-experimental/plugin.toml` → `version = "0.4.4"`;
  `package.json` → `version = "2.7.0"`, `@opencode/plugin = "^2.7.0"`;
  `scripts/check-gui.mjs` — 2 новые проверки соответствия версий (30 всего) и уточнённый
  комментарий про `2.7.x`; `gui-experimental/page.js` — комментарий про `LinkOpen::Click`.
- **Проверки против SDK `2.7.0`:** `npm.cmd run build` (`GUI CHECK OK: 30 checks passed`),
  `npm.cmd run typecheck` (чисто), `npm.cmd run test:schema` (`Decode Provider.Info OK`,
  `Decode Model.Info OK`), `npm.cmd run smoke` (`SMOKE OK: 42 checks passed against
  @opencode/plugin 2.7.0`).
- **Не проверено нативно:** запуск Desktop `2.7.0` с этим плагином не выполнялся (локально
  установлен `2.6.7`); совместимость подтверждена исходниками `v2.7.0` и тестами против SDK `2.7.0`.
