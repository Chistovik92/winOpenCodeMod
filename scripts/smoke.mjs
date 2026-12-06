// Smoke test for the plugin's server half against the INSTALLED @opencode/plugin SDK.
//
// Bundles src/index.ts with esbuild (`@opencode/plugin`, `effect` and `undici`
// stay external, so the real SDK code from node_modules runs), loads the bundle
// in Node, calls `setup()` with a stubbed host context and drives every RPC
// handler the way the desktop does.
//
// It never touches real user data:
//   - config-editing handlers run against a throwaway sandbox via XDG_CONFIG_HOME;
//   - handlers that call ai.starimg.ru are not invoked (no network).
//
// Usage: npm run smoke   (after `npm install`)
import { build } from "esbuild"
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { homedir } from "node:os"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..")
const OPENAI_COMPATIBLE = "@opencode/ai/providers/openai-compatible"

// --- tiny assertion helpers -------------------------------------------------
let failed = 0
let passed = 0
const check = (name, condition, detail = "") => {
  if (condition) {
    passed++
    console.log(`ok    ${name}`)
  } else {
    failed++
    console.log(`FAIL  ${name}${detail ? ` -- ${detail}` : ""}`)
  }
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
const sleep = (ms) => new Promise((done) => setTimeout(done, ms))
const pkgVersion = (name) =>
  JSON.parse(readFileSync(join(root, "node_modules", name, "package.json"), "utf8")).version

// --- stub host ----------------------------------------------------------------
// Emulates the piece of the plugin Context this plugin uses. Source definitions
// are immutable, as in the real host: every run rebuilds the live set from
// copies, then applies the transforms in registration order (a disposed
// transform is skipped). Runs happen on `reload()`, i.e. wherever the real host
// would reload.
function createHost(seed) {
  const store = new Map(Object.entries(seed))
  const source = new Map()
  const live = new Map()
  const transforms = []
  let definition
  let handlers
  let reloads = 0

  const record = (info, models = []) => ({
    provider: info,
    models: new Map(models.map((model) => [model.id, model])),
  })
  const editor = {
    list: () => [...live.values()],
    get: (id) => live.get(id),
    add: ({ info, models }) => void live.set(info.id, record(info, models)),
    update: (id, update) => {
      const entry = live.get(id)
      if (entry) update(entry.provider)
    },
    remove: (id) => void live.delete(id),
    models: {
      set: (id, models) => {
        const entry = live.get(id)
        if (entry) entry.models = new Map(models.map((model) => [model.id, model]))
      },
    },
  }
  const runTransforms = () => {
    live.clear()
    for (const [id, entry] of source)
      live.set(
        id,
        record(structuredClone(entry.provider), [...entry.models.values()].map((model) => structuredClone(model))),
      )
    for (const transform of transforms) if (!transform.disposed) transform.callback(editor)
  }

  const ctx = {
    storage: {
      get: async (key) => store.get(key),
      set: async (key, value) => void store.set(key, structuredClone(value)),
      remove: async (key) => void store.delete(key),
      scan: async (options) => ({
        entries: [...store]
          .filter(([key]) => key.startsWith(options.prefix))
          .slice(0, options.limit ?? Infinity)
          .map(([key, value]) => ({ key, value })),
      }),
    },
    provider: {
      transform: async (callback) => {
        const registration = { callback, disposed: false }
        registration.dispose = async () => void (registration.disposed = true)
        transforms.push(registration)
        return registration
      },
      reload: async () => {
        reloads++
        runTransforms()
      },
    },
    rpc: {
      register: async (def, h) => {
        definition = def
        handlers = h
        return { dispose: async () => {}, events: { emit: async () => {} } }
      },
    },
  }

  return {
    ctx,
    store,
    source,
    live,
    transforms,
    get definition() {
      return definition
    },
    get handlers() {
      return handlers
    },
    get reloads() {
      return reloads
    },
    run: runTransforms,
  }
}

const rpcCall = (host, method, input = {}) => host.handlers[method](input, { signal: new AbortController().signal })

// --- isolated config sandbox ---------------------------------------------------
// The AI Star config handlers edit `~/.config/opencode/opencode.json(c)`. Point
// the lookup at a throwaway directory and verify the isolation before use.
const scratch = join(root, "node_modules", ".cache", "winopencodemod-smoke")
mkdirSync(scratch, { recursive: true })
const sandbox = mkdtempSync(join(scratch, "sandbox-"))
const configDir = join(sandbox, "xdg")
mkdirSync(join(configDir, "opencode"), { recursive: true })
process.env.XDG_CONFIG_HOME = configDir
process.env.USERPROFILE = sandbox
process.env.HOME = sandbox
const resolveConfigDir = () =>
  process.env.XDG_CONFIG_HOME
    ? join(process.env.XDG_CONFIG_HOME, "opencode")
    : join(homedir(), ".config", "opencode")

// JSONC -> JSON, so the fixture can carry comments.
const stripComments = (text) => text.replace(/^\s*\/\/.*$/gm, "")
const parseJsonc = (text) => JSON.parse(stripComments(text))

const main = async () => {
  console.log(
    `SDK: @opencode/plugin ${pkgVersion("@opencode/plugin")} | @opencode/schema ${pkgVersion("@opencode/schema")} | effect ${pkgVersion("effect")} | node ${process.version}`,
  )

  // 1. Bundle the plugin's server half, keeping the SDK external.
  const outfile = join(scratch, "plugin.mjs")
  await build({
    entryPoints: [join(root, "src", "index.ts")],
    bundle: true,
    format: "esm",
    platform: "node",
    target: "node22",
    outfile,
    external: ["@opencode/plugin", "effect", "undici"],
    logLevel: "silent",
  })
  check("src/index.ts bundles", true)

  const plugin = (await import(pathToFileURL(outfile).href)).default
  check("default export is Plugin.define({ id, setup })", plugin?.id === "winopencodemod" && typeof plugin.setup === "function")

  // 2. Cold start with saved providers, plus a plugin-stored AI Star.
  const aistar = {
    id: "aistar",
    name: "AI Star",
    baseURL: "https://ai.star.example/v1",
    apiKey: "sk-smoke-not-a-real-key",
    models: [{ id: "star-a", name: "Star A" }],
  }
  const host = createHost({ providers: [aistar] })
  await plugin.setup(host.ctx)

  check("setup registers the plugin-stored provider transform", host.transforms.length === 1)
  const definition = host.definition
  check("RPC registered under the plugin id", definition?.id === "winopencodemod")
  const methods = Object.keys(definition?.methods ?? {})
  check("RPC has a handler for every declared method", same([...methods].sort(), Object.keys(host.handlers).sort()), `${methods.join(", ")}`)

  // The GUI bundle calls these over RPC; a name the server no longer declares
  // would only fail inside the running desktop app.
  const guiSources = [join(root, "src", "gui.tsx"), ...readdirSync(join(root, "src", "gui")).filter((name) => name.endsWith(".tsx")).map((name) => join(root, "src", "gui", name))]
  const guiCalls = new Set(
    guiSources.flatMap((file) => [...readFileSync(file, "utf8").matchAll(/\brpc\((?:ProviderRpc)?\)\.(\w+)\(/g)].map((match) => match[1])),
  )
  check("every RPC method the GUI calls is declared by the server", [...guiCalls].every((method) => methods.includes(method)), `${[...guiCalls].sort().join(", ")}`)

  // The override transform is registered lazily from a startup timer.
  await sleep(20)
  check("override transform registered after activation (startup timer)", host.transforms.length === 2)

  // 3. A config provider shows up after this plugin activated (like `opencode.config.provider`).
  // The host reloads once that plugin has registered its provider.
  host.source.set("cfg", {
    provider: {
      id: "cfg",
      name: "Cfg",
      activation: "enabled",
      package: OPENAI_COMPATIBLE,
      settings: { provider: "cfg", baseURL: "https://cfg.example/v1", apiKey: "cfg-key" },
    },
    models: new Map([["cfg-model", { id: "cfg-model", name: "Cfg Model" }]]),
  })
  await host.ctx.provider.reload()
  let listed = await rpcCall(host, "list")
  const active = host.transforms.filter((transform) => !transform.disposed)
  check("list() re-registers the override transform last", active.length === 2 && active[1] === host.transforms.at(-1))
  check("plugin-stored provider is listed", same(listed.providers.map((provider) => provider.id), ["aistar"]))
  check("config provider is surfaced as external/custom", same(listed.externalProviders.map((provider) => [provider.id, provider.kind, provider.modelCount]), [["cfg", "custom", 1]]))
  check("existingProviderIDs carries the config provider id", same(listed.existingProviderIDs, ["cfg"]))
  check("RPC output is JSON-serializable", typeof JSON.stringify(listed) === "string")

  const acme = (overrides = {}) => ({ id: "acme", name: "Acme", baseURL: "https://llm.acme.example/v1", models: [{ id: "model-a", name: "Model A" }], ...overrides })
  process.env.WINOPENCODEMOD_SMOKE_KEY = "env-key"

  await rpcCall(host, "save", acme({ apiKey: "{env:WINOPENCODEMOD_SMOKE_KEY}", headers: { "X-Extra": "1" } }))
  listed = await rpcCall(host, "list")
  check("save() persists the provider", same(listed.providers.map((provider) => provider.id), ["aistar", "acme"]))
  check("save() writes to plugin storage", same(host.store.get("providers").map((provider) => provider.id), ["aistar", "acme"]))
  let info = host.live.get("acme")?.provider
  check("saved provider is registered by the transform", !!info)
  check("provider uses the openai-compatible package and is enabled", info?.package === OPENAI_COMPATIBLE && info?.activation === "enabled" && info?.name === "Acme")
  check("{env:VAR} API key resolves from the environment", info?.settings?.apiKey === "env-key")
  check("custom headers are forwarded", same(info?.headers, { "X-Extra": "1" }))
  check("models are registered under the provider", same([...host.live.get("acme").models.values()].map((model) => [model.id, model.name]), [["model-a", "Model A"]]))

  await rpcCall(host, "save", acme({ apiKey: "{env:WINOPENCODEMOD_SMOKE_MISSING}" }))
  check("an unset {env:VAR} API key becomes false (no auth)", host.live.get("acme")?.provider?.settings?.apiKey === false)

  // 4. Overrides on a provider this plugin does not own.
  await rpcCall(host, "saveOverride", { id: "cfg", name: "Cfg Renamed", baseURL: "https://cfg-renamed.example/v1" })
  const cfg = host.live.get("cfg")?.provider
  check("saveOverride() renames the config provider and swaps its baseURL", cfg?.name === "Cfg Renamed" && cfg?.settings?.baseURL === "https://cfg-renamed.example/v1")
  check("saveOverride() leaves the rest of the provider intact", cfg?.settings?.apiKey === "cfg-key" && cfg?.package === OPENAI_COMPATIBLE)
  listed = await rpcCall(host, "list")
  check("overridden provider is flagged in list()", listed.externalProviders.find((provider) => provider.id === "cfg")?.overridden === true)
  await host.ctx.provider.reload()
  check("override survives a reload", host.live.get("cfg")?.provider?.name === "Cfg Renamed")

  await rpcCall(host, "removeOverride", { id: "cfg" })
  check("removeOverride() restores the source provider", host.live.get("cfg")?.provider?.name === "Cfg" && host.live.get("cfg")?.provider?.settings?.baseURL === "https://cfg.example/v1")

  // 5. Bulk import: new, external, plugin-stored and invalid entries, plus bad files.
  const good = join(sandbox, "providers.json")
  writeFileSync(
    good,
    JSON.stringify([
      { id: "imp", name: "Imported", baseURL: "https://imp.example/v1", models: [{ id: "i-1", name: "I1" }] },
      { id: "cfg", name: "Cfg Imported", baseURL: "https://cfg-imported.example/v1" },
      { id: "broken" },
      { id: "acme", name: "Acme v2", baseURL: "https://llm.acme.example/v2", models: [{ id: "model-b", name: "Model B" }] },
    ]),
  )
  const bad = join(sandbox, "broken.json")
  writeFileSync(bad, "{ not json")
  const imported = await rpcCall(host, "importProviders", { paths: [good, bad, join(sandbox, "missing.json")] })
  check("importProviders() classifies entries", same(imported.added, ["imp"]) && same(imported.overridden, ["cfg"]) && same(imported.updated, ["acme"]), JSON.stringify(imported))
  check("importProviders() reports the entry without a name", same(imported.skipped, [{ id: "broken", reason: "missing id or name" }]))
  check("importProviders() reports unreadable files per path", imported.errors.length === 2 && imported.errors.every((error) => error.includes(".json")))
  listed = await rpcCall(host, "list")
  check("imported providers are stored", same(listed.providers.map((provider) => provider.id), ["aistar", "acme", "imp"]))
  check("plugin-stored provider was fully replaced by the import", host.live.get("acme")?.provider?.settings?.baseURL === "https://llm.acme.example/v2" && host.live.get("acme")?.models?.has("model-b") === true)
  check("external provider got an override from the import", host.live.get("cfg")?.provider?.settings?.baseURL === "https://cfg-imported.example/v1")

  // 6. AI Star paths that need no network.
  await rpcCall(host, "remove", { id: "aistar" })
  check("remove() deletes the provider", !host.live.has("aistar") && same(host.store.get("providers").map((provider) => provider.id), ["acme", "imp"]))
  let message = ""
  try {
    await rpcCall(host, "aiStarUpdateModels")
  } catch (error) {
    message = error.message
  }
  check("aiStarUpdateModels() fails with a readable error when AI Star is absent", message === "AI Star provider not found or missing API key", message)
  message = ""
  try {
    await rpcCall(host, "aiStarWriteToConfig")
  } catch (error) {
    message = error.message
  }
  check("aiStarWriteToConfig() fails with a readable error when AI Star is absent", message === "AI Star base URL not found. Activate AI Star first.", message)

  const isolated = resolveConfigDir().startsWith(sandbox)
  check("config sandbox is isolated (no real config is touched)", isolated, resolveConfigDir())
  if (!isolated) return

  // 7. Editing the user's opencode.jsonc text: comments and unrelated entries must survive.
  const configFile = join(configDir, "opencode", "opencode.jsonc")
  writeFileSync(
    configFile,
    [
      "{",
      "  // smoke fixture: this comment must survive every edit",
      '  "$schema": "https://opencode.ai/config.json",',
      '  "provider": {',
      '    "agentrouter": {',
      '      "name": "AgentRouter",',
      '      "npm": "@ai-sdk/openai-compatible",',
      '      "options": { "baseURL": "https://agentrouter.example/v1" }',
      "    },",
      '    "aistar": {',
      '      "name": "AI Star (old)",',
      '      "npm": "@ai-sdk/openai-compatible",',
      '      "options": { "baseURL": "https://old.example/v1" }',
      "    }",
      "  }",
      "}",
      "",
    ].join("\n"),
  )
  await rpcCall(host, "save", aistar)
  const written = await rpcCall(host, "aiStarWriteToConfig")
  let text = readFileSync(configFile, "utf8")
  let parsed = parseJsonc(text)
  check("aiStarWriteToConfig() edits the config in place", written.replaced === true && written.updated === true && resolve(written.path) === resolve(configFile), JSON.stringify(written))
  check("aiStarWriteToConfig() replaces the AI Star entry", parsed.provider.aistar.name === "AI Star" && parsed.provider.aistar.options.baseURL === aistar.baseURL && parsed.provider.aistar.options.apiKey === aistar.apiKey)
  check("aiStarWriteToConfig() writes the model list", parsed.provider.aistar.models["star-a"]?.name === "Star A")
  check("aiStarWriteToConfig() keeps comments and unrelated providers", text.includes("// smoke fixture: this comment must survive every edit") && parsed.provider.agentrouter.name === "AgentRouter")

  const removed = await rpcCall(host, "aiStarRemoveHardcodedModels")
  text = readFileSync(configFile, "utf8")
  parsed = parseJsonc(text)
  check("aiStarRemoveHardcodedModels() removes the models block", removed.removed === true && parsed.provider.aistar.models === undefined)
  check("aiStarRemoveHardcodedModels() leaves the rest valid", parsed.provider.aistar.options.baseURL === aistar.baseURL && parsed.provider.agentrouter.name === "AgentRouter" && text.includes("// smoke fixture"))
  check("aiStarRemoveHardcodedModels() is idempotent", (await rpcCall(host, "aiStarRemoveHardcodedModels")).removed === false)
}

try {
  await main()
} catch (error) {
  failed++
  console.log(`FAIL  smoke run threw: ${error?.stack ?? error}`)
} finally {
  rmSync(sandbox, { recursive: true, force: true })
}
console.log("")
console.log(
  failed === 0
    ? `SMOKE OK: ${passed} checks passed against @opencode/plugin ${pkgVersion("@opencode/plugin")}`
    : `SMOKE FAILED: ${failed} failed, ${passed} passed (node ${process.version}, @opencode/plugin ${pkgVersion("@opencode/plugin")})`,
)
process.exit(failed === 0 ? 0 : 1)
