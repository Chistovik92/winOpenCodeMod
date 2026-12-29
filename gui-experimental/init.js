// winOpenCodeMod GUI half: Settings > Providers, provider forms and AI Star tools.
// Psychoscript (contract 1.23). The server half lives in src/index.ts and exposes
// RPC under the "winopencodemod" id; Server.RpcAsync needs the "server-rpc" capability.

const plugin = require("@opencode/plugin");
const page = require("./page.js");
const dialogs = require("./dialogs.js");

module.exports = plugin.defineWindow((ctx) => {
    const I18n = ctx.GetService("I18n");
    const Server = ctx.GetService("Server");
    const Dialog = ctx.GetService("Dialog");
    const Layout = ctx.GetService("Layout");
    const Toast = ctx.GetService("Toast");
    const System = ctx.GetService("System");
    const Links = ctx.GetService("Links");
    const Workspace = ctx.GetService("Workspace");

    const rev = ctx.CreateSignal();
    const t = (key, args) => I18n.T(key, args);

    // Host-owned editors are allocated in a fixed order during setup so their handles
    // stay stable across hot reloads regardless of which dialog opens first.
    const editors = {
        providerID: ctx.CreateEditor(""),
        name: ctx.CreateEditor(""),
        baseURL: ctx.CreateEditor(""),
        apiKey: ctx.CreateEditor(""),
        accessCode: ctx.CreateEditor(""),
    };

    const state = {
        data: null,
        loading: true,
        busy: {},
        form: null,
        external: null,
        aistarOpen: false,
        aistarError: null,
    };

    const services = {
        ctx,
        I18n,
        Server,
        Dialog,
        Layout,
        Toast,
        System,
        Links,
        Workspace,
        rev,
        t,
        editors,
        state,
        refresh,
        version,
        rpc,
        toastError,
        rpcResult,
        closeDialog,
        openForm,
        openExternalForm,
        openAISTarActivation,
    };

    function version() {
        return `${rev.Version()}|${state.loading ? 1 : 0}|${state.data == null ? 0 : state.data.revision}|${Object.values(state.busy).join("")}|${state.form == null ? "" : state.form.version}|${state.external == null ? "" : state.external.version}|${state.aistarOpen ? 1 : 0}|${state.aistarError || ""}|${Object.values(editors).map((e) => e.Version()).join(",")}`;
    }

    function refresh() {
        state.loading = true;
        rev.Fire();
        task.spawn(async () => {
            try {
                const res = await rpc("list", {});
                state.data = rpcResult(res);
                if (!res || !res.ok) {
                    toastError(res);
                }
            } catch (err) {
                toastError(err);
            } finally {
                state.loading = false;
                rev.Fire();
            }
        });
    }

    function rpc(method, input) {
        return Server.RpcAsync("winopencodemod", method, input);
    }

    // `Server.RpcAsync` resolves to a ServerResponse whose `json` is the raw
    // HTTP body: `{ output: <rpc result> }` on 2xx, `{ message }` on errors.
    function rpcResult(res) {
        return res && res.ok ? res.json?.output ?? res.json : null;
    }

    function errorMessage(err) {
        if (err == null) return "Unknown error";
        if (typeof err === "string") return err;
        if (typeof err === "object") {
            if (typeof err.error === "string" && err.error) return err.error;
            if (typeof err.message === "string" && err.message) return err.message;
        }
        return String(err);
    }

    function toastError(err) {
        Toast.Error(t("common.requestFailed"), errorMessage(err));
    }

    function closeDialog() {
        Dialog.Close();
        state.form = null;
        state.external = null;
        state.aistarOpen = false;
        state.aistarError = null;
        rev.Fire();
    }

    function openForm(editing) {
        const taken = new Set(state.data?.existingProviderIDs ?? []);
        for (const p of state.data?.providers ?? []) taken.add(p.id);
        if (editing) taken.delete(editing.id);
        state.form = dialogs.createProviderForm(editing, taken, services);
        Dialog.Open("provider-form");
        rev.Fire();
    }

    function openExternalForm(provider) {
        state.external = dialogs.createExternalProviderForm(provider, services);
        Dialog.Open("external-provider-form");
        rev.Fire();
    }

    function openAISTarActivation() {
        state.aistarOpen = true;
        state.aistarError = null;
        editors.accessCode.SetText("");
        Dialog.Open("aistar-activation");
        rev.Fire();
    }

    for (const editor of Object.values(editors)) {
        editor.Changed.Connect(() => rev.Fire());
    }

    ctx.AddSettingsPage({
        id: "winopencodemod-provider",
        title: t("settings.providers.title"),
        description: t("settings.providers.description"),
        icon: "providers",
        entries: [
            {
                id: "settings-providers-add",
                title: t("settings.providers.entryTitle"),
                description: t("settings.providers.description"),
                keywords: "provider custom openai compatible base url api key models import aistar",
            },
        ],
        render: (v) => v.Memo("page", version(), () => page.render(v, services)),
    });

    ctx.AddDialog({
        id: "provider-form",
        title: t("provider.custom.title"),
        size: "large",
        render: (v) => v.Memo("provider-form", version(), () => dialogs.renderProviderForm(v, services)),
        onDismiss: closeDialog,
    });

    ctx.AddDialog({
        id: "external-provider-form",
        title: t("provider.external.title.edit"),
        size: "large",
        render: (v) => v.Memo("external-provider-form", version(), () => dialogs.renderExternalProviderForm(v, services)),
        onDismiss: closeDialog,
    });

    ctx.AddDialog({
        id: "aistar-activation",
        title: t("aistar.activate.title"),
        size: "normal",
        render: (v) => v.Memo("aistar-activation", version(), () => dialogs.renderAISTarActivation(v, services)),
        onDismiss: closeDialog,
    });

    ctx.AddCommand({
        id: "providers",
        title: t("settings.providers.commandTitle"),
        run: () => Layout.OpenSettings("winopencodemod-provider"),
    });

    refresh();
});
