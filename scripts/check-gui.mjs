// Static verification of the Psychoscript GUI half against @opencode/plugin 2.7.x contract.
//
// Checks:
//   - plugin.toml parses as TOML and matches gui-experimental/plugin.schema.json
//   - every local `require("./...")` resolves to a file inside the plugin folder
//   - every GUI JS file parses as JavaScript
//   - every UI prop/icon/semantic color token used by the GUI exists in contract 1.23
//   - every RPC method the GUI calls is declared by src/rpc.ts
//   - every I18n.T key used by the GUI has en and ru translations
import { readFileSync, readdirSync, statSync } from "node:fs"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { Script } from "node:vm"

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..")
const gui = join(root, "gui-experimental")
const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"))
const dts = readFileSync(join(root, "node_modules/@opencode/plugin/gui-experimental/opencode.d.ts"), "utf8")
const schema = JSON.parse(readFileSync(join(root, "node_modules/@opencode/plugin/gui-experimental/plugin.schema.json"), "utf8"))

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

function parseToml(text) {
  const out = {}
  let section = out
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim()
    if (!line || line.startsWith("#")) continue
    const m = line.match(/^\[\[?([^\]]+)\]\]?$/)
    if (m) {
      const sec = m[1]
      section = sec === "settings_search" ? (out.settings_search ??= []) : (out[sec] ??= {})
      continue
    }
    const kv = line.match(/^(\w+)\s*=\s*(.+)$/)
    if (!kv) throw new Error(`bad TOML line: ${line}`)
    const key = kv[1]
    let val = kv[2].trim()
    if (val.startsWith('"')) val = val.slice(1, val.lastIndexOf('"'))
    else if (val.startsWith("[")) val = JSON.parse(val.replace(/'/g, '"'))
    else if (val === "true" || val === "false") val = val === "true"
    else if (/^\d+$/.test(val)) val = Number(val)
    if (Array.isArray(section)) section.push({ [key]: val })
    else section[key] = val
  }
  return out
}

const manifestText = readFileSync(join(gui, "plugin.toml"), "utf8")
const manifest = parseToml(manifestText)
check("plugin.toml is valid TOML with required fields", !!manifest.id && !!manifest.name && !!manifest.version && !!manifest.contract)
check("plugin id/schema matches contract", schema.title.includes(manifest.contract), schema.title)
check("plugin.toml keys are allowed by schema", Object.keys(manifest).every((k) => k in schema.properties), Object.keys(manifest).join(", "))
check("plugin.toml id matches pattern", new RegExp(schema.properties.id.pattern).test(manifest.id))
check("plugin.toml version matches semver", new RegExp(schema.properties.version.pattern).test(manifest.version))
check("plugin.toml contract matches pattern", new RegExp(schema.properties.contract.pattern).test(manifest.contract))
check("plugin.toml capabilities are valid", (manifest.capabilities ?? []).every((c) => schema.properties.capabilities.items.enum.includes(c)))
check("plugin.toml entry exists", manifest.entry && statSync(join(gui, manifest.entry)).isFile())
check("package.json exports ./gui-experimental manifest", pkg.exports?.["./gui-experimental"] === "./gui-experimental/plugin.toml", JSON.stringify(pkg.exports))
check("package.json files includes gui-experimental", (pkg.files ?? []).includes("gui-experimental"))
check("package.json targets OpenCode 2.7.0 SDK", pkg.version === "2.7.0" && pkg.dependencies?.["@opencode/plugin"] === "^2.7.0", `${pkg.version} / ${pkg.dependencies?.["@opencode/plugin"]}`)
check("plugin.toml version is 0.4.4", manifest.version === "0.4.4", manifest.version)

function listFiles(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name)
    return e.isDirectory() ? listFiles(p) : [p]
  })
}
const files = listFiles(gui)
const jsFiles = files.filter((f) => f.endsWith(".js"))
check("GUI has JS modules", jsFiles.length >= 4, `${jsFiles.length} files`)
for (const f of jsFiles) {
  try {
    new Script(readFileSync(f, "utf8"), { filename: f })
    check(`${f.replace(root + "\\", "")} parses`, true)
  } catch (err) {
    check(`${f.replace(root + "\\", "")} parses`, false, err.message)
  }
}

const missingRequires = []
for (const f of jsFiles) {
  const text = readFileSync(f, "utf8")
  for (const m of text.matchAll(/require\("([^"]+)"\)/g)) {
    const id = m[1]
    if (id === "@opencode/plugin" || id === "@opencode/ui") continue
    const target = resolve(dirname(f), id)
    if (!target.startsWith(gui) || !statSync(target, { throwIfNoEntry: false })?.isFile()) {
      missingRequires.push(`${f}: ${id}`)
    }
  }
}
check("every local require resolves inside the plugin folder", missingRequires.length === 0, missingRequires.join(", "))

// Collect contract symbols.
function block(name) {
  const i = dts.indexOf(`interface ${name} {`)
  if (i < 0) return ""
  return dts.slice(i, dts.indexOf("\n}", i))
}
function union(name) {
  const i = dts.indexOf(`type ${name} =`)
  if (i < 0) return ""
  return dts.slice(i, dts.indexOf(";", i))
}
const uiProps = new Set()
for (const m of dts.matchAll(/^interface (Ui\w+Props) \{/gm)) {
  const body = block(m[1])
  for (const p of body.matchAll(/^\s{4}(\w+)\??:/gm)) uiProps.add(p[1])
}
const icons = new Set([...union("BuiltinIconName").matchAll(/"([^"]+)"/g)].map((m) => m[1]))
const tokens = new Set([...union("SemanticToken").matchAll(/"([^"]+)"/g)].map((m) => m[1]))

const guiText = jsFiles.map((f) => readFileSync(f, "utf8")).join("\n")
const unknownProps = []
for (const f of jsFiles) {
  const text = readFileSync(f, "utf8")
  for (const m of text.matchAll(/\bui\.(\w+)\(\s*\{/g)) {
    if (!/^\w+$/.test(m[1]) || m[1] === "hex" || m[1] === "each") continue
    // Walk braces from the opening `{` so only this call's own props are inspected.
    const start = m.index + m[0].length - 1
    let depth = 0
    let end = start
    for (let i = start; i < text.length; i++) {
      if (text[i] === "{") depth++
      else if (text[i] === "}") {
        depth--
        if (depth === 0) { end = i; break }
      }
    }
    const snippet = text.slice(start, end)
    for (const p of snippet.matchAll(/^\s{4,}([a-zA-Z]\w*)\s*:/gm)) {
      if (!uiProps.has(p[1])) unknownProps.push(`${f}: ui.${m[1]}.${p[1]}`)
    }
  }
}
check("every ui.* prop exists in contract 1.23", unknownProps.length === 0, [...new Set(unknownProps)].join(", "))

const usedIcons = [...guiText.matchAll(/\bicon:\s*"([^"]+)"/g)].map((m) => m[1])
check("every icon name exists in contract 1.23", usedIcons.every((i) => icons.has(i)), [...new Set(usedIcons.filter((i) => !icons.has(i)))].join(", "))

const usedTokens = [...guiText.matchAll(/\b(?:color|fill):\s*"([a-z][a-z0-9-]+)"/g)].map((m) => m[1])
check("every semantic token exists in contract 1.23", usedTokens.every((t) => tokens.has(t)), [...new Set(usedTokens.filter((t) => !tokens.has(t)))].join(", "))

const rpcDef = readFileSync(join(root, "src/rpc.ts"), "utf8")
const methodsStart = rpcDef.indexOf("  methods: {")
const methodsEnd = rpcDef.indexOf("\n  events: {", methodsStart)
const methods = new Set([...rpcDef.slice(methodsStart, methodsEnd).matchAll(/^\s{4}(\w+):\s*\{/gm)].map((m) => m[1]))
const calledMethods = new Set([...guiText.matchAll(/\brpc\("(\w+)"/g)].map((m) => m[1]))
check("every RPC method the GUI calls is declared by the server", [...calledMethods].every((m) => methods.has(m)), [...calledMethods].filter((m) => !methods.has(m)).join(", "))
check("importProviders is wired to the native file picker with a prompt fallback", /PickFileAsync/.test(guiText) && /PromptAsync/.test(guiText) && calledMethods.has("importProviders"))

const dialogsText = readFileSync(join(gui, "dialogs.js"), "utf8")
check("dialog validation reads model/header editors, not raw string fields", !/\b(?:model|header|h)\.(?:id|name|key|value)\.trim\(\)/.test(dialogsText))
check("blank model/header rows initialize string fields", /blankModel[\s\S]*?id: ""[\s\S]*?\n\}/.test(dialogsText) && /blankHeader[\s\S]*?key: ""[\s\S]*?\n\}/.test(dialogsText))
check("no diagnostic DBG toasts remain in GUI", !/\bDBG\b/.test(guiText))
check("docs links use ui.markdown onLink so onLink fires in desktop 2.6.7/2.7.0", (guiText.match(/\bui\.markdown\(\{[\s\S]*?source:\s*`\[\$\{t\("provider\.custom\.description\.link"\)\}\]\(https:\/\/opencode\.ai\/docs\/providers\/#custom\)`/g) ?? []).length >= 2 && (guiText.match(/onLink:\s*\(ev\)\s*=>\s*s\.Links\.Open/g) ?? []).length >= 2)

const en = JSON.parse(readFileSync(join(gui, "locales/en.json"), "utf8"))
const ru = JSON.parse(readFileSync(join(gui, "locales/ru.json"), "utf8"))
const usedKeys = new Set([...guiText.matchAll(/\bt\("([^"]+)"/g)].map((m) => m[1]))
for (const m of guiText.matchAll(/\bt\((?:\w+ \? )?"([^"]+)" : "([^"]+)"/g)) {
  usedKeys.add(m[1])
  usedKeys.add(m[2])
}
const missingKeys = [...usedKeys].filter((k) => !(k in en) || !(k in ru))
check("locales/en.json and ru.json cover every key used by the GUI", missingKeys.length === 0 && Object.keys(en).length === Object.keys(ru).length, missingKeys.join(", "))
check("locale catalogs are valid JSON", Object.keys(en).length > 0 && Object.keys(ru).length === Object.keys(en).length)

// Instantiate init.js in a sandboxed VM and verify the `services` object handed to page.js
// and dialogs.js contains every symbol they access (s.rev, s.t, s.rpc, ...).
const initText = readFileSync(join(gui, "init.js"), "utf8")
const requiredServices = new Set()
for (const f of jsFiles.filter((f) => f !== join(gui, "init.js"))) {
  const text = readFileSync(f, "utf8")
  for (const m of text.matchAll(/\bs\.(\w+)/g)) requiredServices.add(m[1])
}
let services = null
try {
  const fakeSignal = () => ({ Version: () => 0, Fire: () => {}, Connect: () => {} })
  const fakeEditor = () => ({ Version: () => 0, Text: () => "", SetText: () => {}, Changed: { Connect: () => {} } })
  const fakeService = (name) => name === "I18n" ? { T: (key) => key } : {}
  const ctx = {
    GetService: fakeService,
    CreateSignal: fakeSignal,
    CreateEditor: fakeEditor,
  }
  let defineWindow = null
  const fakePlugin = { defineWindow: (fn) => { defineWindow = fn } }
  const fakeRequire = (id) => {
    if (id === "@opencode/plugin") return fakePlugin
    if (id === "./page.js") return { render: (_v, s) => { services = s } }
    if (id === "./dialogs.js") return { render: () => null }
    throw new Error(`unexpected require in init.js: ${id}`)
  }
  let settingsPage = null
  ctx.AddSettingsPage = (entry) => { settingsPage = entry }
  ctx.AddDialog = () => {}
  ctx.AddCommand = () => {}
  new Script(initText, { filename: join(gui, "init.js") }).runInNewContext({
    require: fakeRequire,
    module: { exports: {} },
    task: { spawn: () => {} },
  })
  if (typeof defineWindow !== "function") throw new Error("defineWindow was not called")
  defineWindow(ctx)
  if (!settingsPage || typeof settingsPage.render !== "function") throw new Error("AddSettingsPage was not called")
  const fakeV = { Memo: (_key, _version, fn) => fn() }
  settingsPage.render(fakeV)
  if (!services || typeof services !== "object") throw new Error("no services object passed to page.render")
} catch (err) {
  check("init.js exposes services required by page.js and dialogs.js", false, err.message)
}
if (services) {
  const missing = [...requiredServices].filter((k) => !(k in services))
  check("init.js exposes services required by page.js and dialogs.js", missing.length === 0, missing.join(", "))
}

console.log("")
console.log(failed === 0 ? `GUI CHECK OK: ${passed} checks passed` : `GUI CHECK FAILED: ${failed} failed, ${passed} passed`)
process.exit(failed === 0 ? 0 : 1)
