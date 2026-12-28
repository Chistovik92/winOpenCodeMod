# winOpenCodeMod

Плагин для OpenCode Desktop 2.6.x, который возвращает форму **Custom provider** из v1.19.x
в **Settings → Providers**: добавление, редактирование, импорт и удаление кастомных
OpenAI-совместимых провайдеров без ручной правки `opencode.json`.

> **Версия:** плагин собран и проверен против `@opencode/plugin` **2.6.7** (contract GUI `1.23`).
> В OpenCode 2.6.0 старый Electron/SolidJS-рантайм GUI заменён на Psychoscript, поэтому
> GUI-половина полностью перенесена в `gui-experimental/` (TOML-манифест + JS-модули).
> Серверная половина (`src/index.ts`, `src/rpc.ts`) сохранила совместимость с 2.6.7.

## Возможности

- Страница **Providers** в настройках (en + ru), команда в палитре для быстрого перехода.
- Форма кастомного провайдера: ID, имя, Base URL, API-ключ, модели, дополнительные заголовки.
- Переопределение и сброс уже установленных провайдеров.
- Массовый импорт провайдеров из файлов через нативный диалог выбора.
- Инструменты AI Star: активация, обновление списка моделей, запись в конфиг, удаление
  захардкоженных моделей.
- Провайдеры хранятся в plugin storage и переприменяются при каждой загрузке через
  provider transform, поэтому сразу доступны в списке моделей.

## Структура

- `src/index.ts`, `src/rpc.ts` — серверная половина (трансформ провайдеров + RPC `winopencodemod`).
- `gui-experimental/plugin.toml` — манифест окна (contract `1.23`, capability `server-rpc`).
- `gui-experimental/init.js`, `page.js`, `dialogs.js`, `common.js` — GUI на Psychoscript.
- `gui-experimental/locales/{en,ru}.json` — каталоги локализации хоста.
- `scripts/check-gui.mjs`, `scripts/smoke.mjs`, `scripts/test-schema.mjs` — проверки.

## Сборка и проверка

```sh
npm.cmd install
npm.cmd run build        # статическая проверка GUI против contract 1.23
npm.cmd run typecheck    # tsc --noEmit для серверной половины
npm.cmd run test:schema  # проверка объектов провайдера/модели реальными схемами
npm.cmd run smoke        # 42 проверки серверной половины против установленного SDK
```

`smoke` собирает серверную половину, вызывает `setup()` со заглушкой хоста и проходит
все RPC-обработчики. Сеть не используется, реальный конфиг не трогается (правки
`opencode.jsonc` идут в изолированную песочницу).

## Установка в OpenCode 2.6.x

Добавьте путь к папке плагина в `opencode.json` (`C:\Users\<you>\.config\opencode\opencode.json`
на Windows) или в `opencode.jsonc`:

```json
{
  "$schema": "https://opencode.ai/config.json",
  "plugins": ["E:/git/winOpenCodeMod"]
}
```

Команда `opencode plugin add` принимает только пакеты из npm-реестра или Git-спецификаторы,
поэтому локальную папку подключают через `plugins` в конфиге. После изменения конфига
перезапустите сервис (`opencode service stop` и `opencode service start`) или приложение.

`opencode --plugin-hot` включает горячую перезагрузку плагинов для разработки.

При первом запуске подтвердите запрошенные разрешения (`server-rpc` нужен для вызовов RPC
серверной половины из GUI).

Затем откройте **Settings → Providers** и нажмите **Add provider**.

## Язык общения

В этом проекте общение с пользователем ведётся **на русском языке** (см. `AGENTS.md`).
