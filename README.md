# winOpenCodeMod

Плагин для OpenCode Desktop 2.6.x/2.7.x, который возвращает форму **Custom provider** из v1.19.x
в настройки: добавление, редактирование, импорт и удаление кастомных OpenAI-совместимых
провайдеров без ручной правки `opencode.json`.

> **Версия:** плагин `0.4.4` собран и проверен против OpenCode Desktop **2.7.0**
> (`@opencode/plugin` **2.7.0**, contract GUI `1.23`). В OpenCode 2.6.0 старый
> Electron/SolidJS-рантайм GUI заменён на Psychoscript, поэтому GUI-половина полностью
> перенесена в `gui-experimental/` (TOML-манифест + JS-модули). Серверная половина
> (`src/index.ts`, `src/rpc.ts`) сохранила совместимость с 2.6.x/2.7.x.
> Работает **нативно**, без диагностического прокси `28895`.

## Совместимость версий

Версия мода (`plugin.toml` / тег `vX.Y.Z`) подбирается по версии **OpenCode Desktop**:
старшая версия OpenCode → соответствующая ветка мода. Файл `package.json` хранит
целевую версию OpenCode в поле `version` и минимальную версию SDK в
`@opencode/plugin`; для ветки `0.4.x` GUI contract равен `1.23`.

| OpenCode Desktop | winOpenCodeMod (тег / `plugin.toml`) | `@opencode/plugin` | GUI contract | GUI-рантайм и примечание |
|------------------|--------------------------------------|--------------------|--------------|--------------------------|
| `2.7.0` | **v0.4.4** / `0.4.4` | `^2.7.0` | `1.23` | Psychoscript; текущая версия, ссылка следует настройке `Settings → Browser → Open links in` |
| `2.6.0`–`2.6.7` | **v0.4.3** / `0.4.3` (aka `0.4.0`–`0.4.2`) | `^2.6.7` | `1.23` | Psychoscript; нативная работа без прокси подтверждена на `2.6.7`, `Links.Open` всегда открывал встроенную панель |
| `2.4.5` | `v0.3.4` / `0.3.4` | `^2.4.5` | — | Electron/SolidJS (`src/gui.tsx`) |
| `2.4.2`–`2.4.3` | `v0.3.3` / `0.3.3` | `^2.4.3` | — | Electron/SolidJS |
| `2.2.6` | `v0.1.0`–`v0.3.2` | `2.2.6` | — | Electron/SolidJS |

**Что ставить:**
- OpenCode **2.7.0** → **winOpenCodeMod `0.4.4`** (`v0.4.4`, `@opencode/plugin ^2.7.0`).
- OpenCode **2.6.7** (или любой `2.6.x`) → **winOpenCodeMod `0.4.3`** (`v0.4.3`);
  `0.4.4` тоже совместим по контракту `1.23`, но собран и проверен против `2.7.0`.
- OpenCode **2.4.x / 2.2.x** → ветка **`0.3.x` / `0.1.x–0.3.2`**; мод `0.4.x` на них
  не загрузится (нет Psychoscript-хоста contract `1.23`).
- При обновлении Desktop до `2.7.0` перезапустите `npm.cmd install`, чтобы подтянуть
  `@opencode/plugin 2.7.0`, и подтвердите диалог доверия (content hash `gui-experimental/`
  меняется при обновлении мода).

## Возможности

- Страница **Провайдеры winOpenCodeMod** / **winOpenCodeMod Providers** в настройках (en + ru),
  команда в палитре и отдельный пункт в поиске настроек.
- Форма кастомного провайдера: ID, имя, Base URL, API-ключ, модели, дополнительные заголовки.
- Список, редактирование и удаление пользовательских провайдеров; переопределение и сброс
  уже установленных провайдеров.
- Массовый импорт провайдеров из файлов: нативный диалог выбора с запасным нативным
  запросом полного пути к JSON-файлу.
- Ссылка «документацию по провайдерам» открывает раздел Custom официальной документации
  (`https://opencode.ai/docs/providers/#custom`). В `2.6.7` она открывалась во встроенной
  браузерной панели; в `2.7.0` хост использует `LinkOpen::Click`, поэтому место открытия
  задаётся настройкой **Settings → Browser → Open links in** (по умолчанию системный
  браузер; включите **OpenCode** для встроенной панели, Shift инвертирует выбор).
- Инструменты AI Star: активация, обновление списка моделей, запись в конфиг, удаление
  захардкоженных моделей.
- Провайдеры хранятся в plugin storage и переприменяются при каждой загрузке через
  provider transform, поэтому сразу доступны в списке моделей и во встроенной вкладке
  «Провайдеры» (в разделе «Подключённые провайдеры»).

### Граница contract `1.23`

Встроенная хост-страница **Settings → Провайдеры** формируется самим Desktop из
`/api/provider`, `/api/integration` и `/api/credential` и **не принимает** секции плагинов:
`HostSettingsPage` в `contract.json` допускает только `general` и `servers`, а сервисов
`Integration`/`Credential`/`Providers` в контракте `1.23` нет (`Secrets` изолирован в
`opencode.plugin.<id>`). Поэтому список, изменение и удаление провайдеров внутри
хост-страницы «Провайдеры» недоступны плагину без правок Desktop. Эти операции выполняются
на странице **Провайдеры winOpenCodeMod**; добавленные там провайдеры появляются в
«Подключённых провайдерах» встроенной вкладки с бейджем «Другое» (без учётной записи
`Integration`). Подробности и ссылки на исходники хоста — в `INVESTIGATION.md` (раздел 8).

## Структура

- `src/index.ts`, `src/rpc.ts` — серверная половина (трансформ провайдеров + RPC `winopencodemod`).
- `gui-experimental/plugin.toml` — манифест окна (contract `1.23`, capability `server-rpc`).
- `gui-experimental/init.js`, `page.js`, `dialogs.js`, `common.js` — GUI на Psychoscript.
- `gui-experimental/locales/{en,ru}.json` — каталоги локализации хоста.
- `scripts/check-gui.mjs`, `scripts/smoke.mjs`, `scripts/test-schema.mjs` — проверки.
- `INVESTIGATION.md` — полный журнал расследования, формулы `revision`/хеша доверия и аудит гипотез.
- `NOTES.md` — память проекта, диагностика и прямые запросы к локальному сервису.

## Сборка и проверка

```sh
npm.cmd install
npm.cmd run build        # статическая проверка GUI против contract 1.23 (30 проверок)
npm.cmd run typecheck    # tsc --noEmit для серверной половины
npm.cmd run test:schema  # проверка объектов провайдера/модели реальными схемами
npm.cmd run smoke        # 42 проверки серверной половины против @opencode/plugin 2.7.0
```

`smoke` собирает серверную половину, вызывает `setup()` со заглушкой хоста и проходит
все RPC-обработчики. Сеть не используется, реальный конфиг не трогается (правки
`opencode.jsonc` идут в изолированную песочницу).

## Установка и активация

### 1. Подключение локальной папки

Добавьте путь к папке плагина в `opencode.jsonc` (или `opencode.json`) в каталоге конфига
OpenCode: на Windows это `C:\Users\<you>\.config\opencode\`:

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "plugins": ["E:/git/winOpenCodeMod"]
}
```

Команда `opencode plugin add` принимает только пакеты из npm-реестра или Git-спецификаторы,
поэтому локальную папку подключают через `plugins` в конфиге. Путь можно указывать с прямыми
слешами (`E:/git/winOpenCodeMod`) или экранированными обратными (`E:\\git\\winOpenCodeMod`).

Обязательные условия в `package.json` плагина:

```json
"name": "winopencodemod",
"exports": {
  ".": "./src/index.ts",
  "./gui-experimental": "./gui-experimental/plugin.toml"
}
```

Без `exports["./gui-experimental"]` сервер не находит манифест окна и отдаёт
`404 PluginNotFoundError: No active plugin with a ./gui-experimental manifest: winopencodemod`.

В `gui-experimental/plugin.toml` должны быть `contract = "1.23"` и
`capabilities = ["server-rpc"]`; поле `os` можно не указывать (пустой список разрешает все платформы).

### 2. Перезапуск и доверие

После изменения конфига перезапустите сервис (`opencode service stop` / `opencode service start`)
или приложение. `opencode --plugin-hot` включает горячую перезагрузку плагинов для разработки.

При первом запуске Desktop покажет диалог **«Включить плагин «winOpenCodeMod»?»**
(источник `Package`, capability `Call server plugin RPC methods`). Нажмите **«Включить»**.
Хеш содержимого `gui-experimental/` сохраняется в `plugin_trust` БД Desktop; при любом изменении
файлов GUI диалог появится снова — это штатная проверка доверия, а не ошибка.

### 3. Проверка в UI

Откройте **Settings → Провайдеры winOpenCodeMod** (в en: **winOpenCodeMod Providers**;
в меню настроек есть также встроенная «Провайдеры»). На странице есть кнопки
«Добавить провайдер», «Импорт из файла», «Активировать», «Получить модели»,
«Записать в opencode.jsonc», «Убрать жёсткий список моделей», списки
«Пользовательские/Установленные провайдеры» с «Редактировать»/«Удалить»/«Сбросить».
Быстрый переход: команда «Провайдеры winOpenCodeMod» в палитре
(`Layout.OpenSettings("winopencodemod-provider")`) или пункт «winOpenCodeMod Providers»
в поиске настроек.

> Вкладка **Settings → Extensions → Plugins** показывает список **серверных** плагинов
> (`GET /api/plugin`) и не отображает локальные GUI-плагины Desktop. Для доступа к странице
> плагина используйте пункт «Провайдеры winOpenCodeMod» в меню настроек (или команду в палитре).

### 4. Перенос на другое устройство

1. Установите OpenCode Desktop `2.7.0` (для `0.4.4`) или `2.6.7` (для `0.4.3`, contract GUI `1.23`).
2. Скопируйте папку плагина (например, `E:\git\winOpenCodeMod`) на новое устройство;
   нужно, чтобы в ней были `package.json`, `src/`, `gui-experimental/` и установленные
   зависимости (`npm.cmd install`).
3. В `C:\Users\<you>\.config\opencode\opencode.jsonc` добавьте `"plugins": ["<путь>/winOpenCodeMod"]`.
4. Перезапустите Desktop и подтвердите диалог доверия.
5. Пароль локального сервиса для ручных API-запросов получайте командой
   `opencode-cli.exe service get password` (не храните его в репозитории).

### 5. Смена папки плагина

1. Переместите папку или клонируйте репозиторий в новое место и выполните `npm.cmd install`.
2. Обновите путь в `opencode.jsonc` (`"plugins": ["<новый путь>"]`) и удалите старый,
   чтобы не загружать две копии.
3. Перезапустите сервис и Desktop; при первом запуске с новым путём подтвердите диалог доверия
   (ключ доверия `winopencodemod` привязан к хешу `gui-experimental/`, а не к пути).
4. Проверьте `/api/plugin`: запись `winopencodemod` должна иметь
   `source.path = <новый путь>`, `features = {server: true, rpc: true, gui: true}`,
   `state.status = active`.

### 6. Прямые API-запросы (не обязательно для работы)

На локальном сервисе (`http://127.0.0.1:28894` по умолчанию) действует Basic auth
`opencode:<password>` и заголовок `Accept-Encoding: identity`. Пример на PowerShell:

```powershell
$exe = "$env:LOCALAPPDATA\Programs\@opencode-aidesktop\opencode-cli.exe"
$p = & $exe service get password
$basic = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes("opencode:$p"))
$h = @{ Authorization = "Basic $basic" }
Invoke-RestMethod -Uri 'http://127.0.0.1:28894/api/plugin/gui?id=winopencodemod&include=files' -Headers $h
```

RPC вызывается как `POST /api/rpc/winopencodemod/<method>`; конверт `{"input":{}}` допустим,
но не обязателен (`input` описан как `optional`). Подробности о `revision`, хеше доверия
и нативном сидкаре — в `INVESTIGATION.md` и `NOTES.md`.

## Язык общения

В этом проекте общение с пользователем ведётся **на русском языке** (см. `AGENTS.md`).
