# winOpenCodeMod

A GUI plugin for OpenCode Desktop that restores the v1.19.x **Custom provider** form
inside **Settings в†’ Providers**. It lets you add, edit and delete custom
OpenAI-compatible providers without editing `opencode.json` by hand.

> **Versioning:** the plugin version mirrors the OpenCode Desktop / `@opencode/plugin`
> release it is built against (currently **2.4.5**). The plugin is verified with
> `typecheck` + `build` + `smoke` against that exact SDK version.
>
> At runtime the host always supplies its own `@opencode/plugin` and `effect`, so the
> copy in `node_modules` is only used for building and verifying. That makes a bump low-risk:
> the checks below tell you whether the new SDK still accepts the plugin as is.

## What it does

- Adds a **Providers** settings page.
- Reproduces the v1.19.x "Custom provider" form (fields, layout and copy, en + ru).
- Persists custom providers in OpenCode plugin storage and re-applies them on every
  reload via the provider transform, so they show up as selectable models.

## Stack

- TypeScript + Solid.js, bundled with Vite using the `@opencode/plugin/gui/vite` preset.
- Server half: `src/index.ts` (provider transform + RPC).
- GUI half: `src/gui.tsx` в†’ `dist/gui-experimental.cjs`.

## Build

```sh
npm install
npm run build        # produces dist/gui-experimental.cjs
npm run typecheck    # tsc --noEmit
```

## Verify against the installed SDK

```sh
npm run smoke        # loads src/index.ts against the installed @opencode/plugin
npm run test:schema  # decodes the plugin's provider/model objects with the real schemas
```

`smoke` bundles the server half, calls `setup()` with a stubbed host and drives every
RPC handler. It needs no network and never touches your real config: the handlers that edit
`opencode.jsonc` run in a throwaway sandbox.

## Install

Add the plugin to `opencode.json` (desktop reads plugins from
`C:\Users\<you>\.config\opencode\opencode.json` on Windows). Use the `plugins` key —
the older `plugin` key is deprecated:

```json
{
  "$schema": "https://opencode.ai/config.json",
  "plugins": ["E:/Git/winOpenCodeMod"]
}
```

Then open **Settings в†’ Providers** and use **Add provider**.
