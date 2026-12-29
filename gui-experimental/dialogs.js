// Provider add/edit, external provider override and AI Star activation dialogs.
// Each form owns an `Editor` per input; `view.Memo` rebuilds only when `version()` changes.

const {
    ui, ERROR_TEXT, LABEL_TEXT, DESC_TEXT, EMPTY_TEXT, LINK_TEXT,
    errorMessage, field, footer, dialogBody,
} = require("./common.js");

const PROVIDER_ID = /^[a-z0-9][a-z0-9-_]*$/;

function nextRow(state) {
    state.row = (state.row ?? 0) + 1;
    return `row-${state.row}`;
}

function blankModel(state) {
    return { row: nextRow(state), id: "", name: "", idEditor: null, nameEditor: null, err: {} };
}

function blankHeader(state) {
    return { row: nextRow(state), key: "", value: "", keyEditor: null, valueEditor: null, err: {} };
}

function createProviderForm(editing, taken, s) {
    const state = {
        editing: editing ?? null,
        taken: new Set(taken),
        row: 0,
        err: {},
        version: 0,
        models: (editing?.models ?? []).map((m) => ({
            row: nextRow(state),
            id: m.id,
            name: m.name,
            err: {},
        })),
        headers: Object.entries(editing?.headers ?? {}).map(([key, value]) => ({
            row: nextRow(state),
            key,
            value,
            err: {},
        })),
    };
    if (state.models.length === 0) state.models.push(blankModel(state));
    if (state.headers.length === 0) state.headers.push(blankHeader(state));
    s.editors.providerID.SetText(editing?.id ?? "");
    s.editors.name.SetText(editing?.name ?? "");
    s.editors.baseURL.SetText(editing?.baseURL ?? "");
    s.editors.apiKey.SetText(editing?.apiKey ?? "");
    return state;
}

function createExternalProviderForm(provider, s) {
    const state = {
        provider,
        row: 0,
        err: {},
        version: 0,
        headers: Object.entries(provider.headers ?? {}).map(([key, value]) => ({
            row: nextRow(state),
            key,
            value,
            err: {},
        })),
    };
    if (state.headers.length === 0) state.headers.push(blankHeader(state));
    s.editors.name.SetText(provider.name ?? "");
    s.editors.baseURL.SetText(provider.baseURL ?? "");
    s.editors.apiKey.SetText(provider.apiKey ?? "");
    return state;
}

function validateProvider(form, s) {
    const t = s.t;
    const providerID = s.editors.providerID.Text().trim();
    const name = s.editors.name.Text().trim();
    const baseURL = s.editors.baseURL.Text().trim();
    const apiKey = s.editors.apiKey.Text().trim();

    const idError = !providerID
        ? t("provider.custom.error.providerID.required")
        : !PROVIDER_ID.test(providerID)
          ? t("provider.custom.error.providerID.format")
          : undefined;
    const nameError = !name ? t("provider.custom.error.name.required") : undefined;
    const urlError = !baseURL
        ? t("provider.custom.error.baseURL.required")
        : !/^https?:\/\//.test(baseURL)
          ? t("provider.custom.error.baseURL.format")
          : undefined;
    const existsError = idError
        ? undefined
        : form.taken.has(providerID)
          ? t("provider.custom.error.providerID.exists")
          : undefined;

    const seenModels = new Set();
    const modelEntries = form.models
        .map((model) => ({
            id: (model.idEditor ? model.idEditor.Text() : (model.id ?? "")).trim(),
            name: (model.nameEditor ? model.nameEditor.Text() : (model.name ?? "")).trim(),
        }))
        .filter((model) => model.id || model.name);
    const modelErrs = modelEntries.map((model) => {
        const eid = seenModels.has(model.id)
            ? t("provider.custom.error.duplicate")
            : !model.id
              ? t("provider.custom.error.required")
              : undefined;
        const ename = !model.name ? t("provider.custom.error.required") : undefined;
        if (model.id) seenModels.add(model.id);
        return { id: eid, name: ename };
    });
    const modelsValid = modelErrs.every((e) => !e.id && !e.name);

    const seenHeaders = new Set();
    const headerErrs = form.headers.map((header) => {
        const key = (header.keyEditor ? header.keyEditor.Text() : (header.key ?? "")).trim();
        const value = (header.valueEditor ? header.valueEditor.Text() : (header.value ?? "")).trim();
        if (!key && !value) return {};
        const ekey = !key
            ? t("provider.custom.error.required")
            : seenHeaders.has(key.toLowerCase())
              ? t("provider.custom.error.duplicate")
              : (seenHeaders.add(key.toLowerCase()), undefined);
        const evalue = !value ? t("provider.custom.error.required") : undefined;
        return { key: ekey, value: evalue };
    });
    const headersValid = headerErrs.every((e) => !e.key && !e.value);

    form.err = { providerID: idError ?? existsError, name: nameError, baseURL: urlError };
    modelErrs.forEach((err, i) => (form.models[i].err = err));
    headerErrs.forEach((err, i) => (form.headers[i].err = err));
    form.version++;
    s.rev.Fire();

    if (idError || existsError || nameError || urlError || !modelsValid || !headersValid) return null;
    return {
        id: providerID,
        name,
        baseURL,
        ...(apiKey ? { apiKey } : {}),
        headers: Object.fromEntries(
            form.headers
                .map((h) => [
                    (h.keyEditor ? h.keyEditor.Text() : (h.key ?? "")).trim(),
                    (h.valueEditor ? h.valueEditor.Text() : (h.value ?? "")).trim(),
                ])
                .filter(([k, v]) => k && v),
        ),
        models: modelEntries,
    };
}

function renderProviderForm(v, s) {
    const form = s.state.form;
    if (!form) return null;
    const t = s.t;
    const editing = form.editing;
    const busy = !!s.state.busy.providerSave;
    const E = s.editors;

    const save = async () => {
        if (busy) return;
        const provider = validateProvider(form, s);
        if (!provider) return;
        s.state.busy.providerSave = true;
        s.rev.Fire();
        try {
            const res = await s.rpc("save", provider);
            if (!res || !res.ok) {
                s.toastError(res);
                return;
            }
            s.Toast.Success(t("provider.saved.toast.title", { provider: provider.name }), t("provider.saved.toast.description", { provider: provider.name }));
            s.closeDialog();
            s.refresh();
        } catch (err) {
            s.toastError(err);
        } finally {
            s.state.busy.providerSave = false;
            s.rev.Fire();
        }
    };

    const modelRows = form.models.map((model, i) =>
        ui.row({ key: `model-row-${model.row}`, w: "full", gap: 8, align: "start" }, [
            ui.col({ w: "full", grow: 1, gap: 4 }, [
                ui.text(t("provider.custom.models.id.label"), LABEL_TEXT),
                ui.field({
                    key: `model-id-${model.row}`,
                    editor: model.idEditor ?? (model.idEditor = s.ctx.CreateEditor(model.id)),
                    w: "full",
                    size: "large",
                    dir: "ltr",
                    placeholder: t("provider.custom.models.id.placeholder"),
                    invalid: !!model.err.id,
                }),
                model.err.id ? ui.text(model.err.id, ERROR_TEXT) : null,
            ]),
            ui.col({ w: "full", grow: 1, gap: 4 }, [
                ui.text(t("provider.custom.models.name.label"), LABEL_TEXT),
                ui.field({
                    key: `model-name-${model.row}`,
                    editor: model.nameEditor ?? (model.nameEditor = s.ctx.CreateEditor(model.name)),
                    w: "full",
                    size: "large",
                    placeholder: t("provider.custom.models.name.placeholder"),
                    invalid: !!model.err.name,
                }),
                model.err.name ? ui.text(model.err.name, ERROR_TEXT) : null,
            ]),
            ui.iconButton({
                key: `model-remove-${model.row}`,
                icon: "trash",
                label: t("provider.custom.models.remove"),
                variant: "ghost",
                disabled: form.models.length <= 1,
                onPress: () => {
                    form.models.splice(i, 1);
                    form.version++;
                    s.rev.Fire();
                },
            }),
        ]),
    );

    const headerRows = form.headers.map((header, i) =>
        ui.row({ key: `header-row-${header.row}`, w: "full", gap: 8, align: "start" }, [
            ui.col({ w: "full", grow: 1, gap: 4 }, [
                ui.text(t("provider.custom.headers.key.label"), LABEL_TEXT),
                ui.field({
                    key: `header-key-${header.row}`,
                    editor: header.keyEditor ?? (header.keyEditor = s.ctx.CreateEditor(header.key)),
                    w: "full",
                    size: "large",
                    dir: "ltr",
                    placeholder: t("provider.custom.headers.key.placeholder"),
                    invalid: !!header.err.key,
                }),
                header.err.key ? ui.text(header.err.key, ERROR_TEXT) : null,
            ]),
            ui.col({ w: "full", grow: 1, gap: 4 }, [
                ui.text(t("provider.custom.headers.value.label"), LABEL_TEXT),
                ui.field({
                    key: `header-value-${header.row}`,
                    editor: header.valueEditor ?? (header.valueEditor = s.ctx.CreateEditor(header.value)),
                    w: "full",
                    size: "large",
                    dir: "ltr",
                    placeholder: t("provider.custom.headers.value.placeholder"),
                    invalid: !!header.err.value,
                }),
                header.err.value ? ui.text(header.err.value, ERROR_TEXT) : null,
            ]),
            ui.iconButton({
                key: `header-remove-${header.row}`,
                icon: "trash",
                label: t("provider.custom.headers.remove"),
                variant: "ghost",
                disabled: form.headers.length <= 1,
                onPress: () => {
                    form.headers.splice(i, 1);
                    form.version++;
                    s.rev.Fire();
                },
            }),
        ]),
    );

    const content = [
        ui.row({ w: "full", gap: 4, align: "center", wrap: true }, [
            ui.text(t("provider.custom.description.prefix"), DESC_TEXT),
            ui.markdown({
                key: "provider-docs-link-dialog",
                source: `[${t("provider.custom.description.link")}](https://opencode.ai/docs/providers/#custom)`,
                size: "small",
                selectable: false,
                onLink: (ev) => s.Links.Open({ href: ev?.href || "https://opencode.ai/docs/providers/#custom" }),
            }),
            ui.text(t("provider.custom.description.suffix"), DESC_TEXT),
        ]),
        // Keep the provider ID field read-only when editing an existing provider.
        field("provider-id", t("provider.custom.field.providerID.label"), E.providerID, {
            placeholder: t("provider.custom.field.providerID.placeholder"),
            description: t("provider.custom.field.providerID.description"),
            error: form.err.providerID,
            disabled: !!editing || busy,
            readOnly: !!editing,
        }),
        field("provider-name", t("provider.custom.field.name.label"), E.name, {
            placeholder: t("provider.custom.field.name.placeholder"),
            error: form.err.name,
            disabled: busy,
        }),
        field("provider-url", t("provider.custom.field.baseURL.label"), E.baseURL, {
            placeholder: t("provider.custom.field.baseURL.placeholder"),
            error: form.err.baseURL,
            disabled: busy,
        }),
        field("provider-api-key", t("provider.custom.field.apiKey.label"), E.apiKey, {
            placeholder: t("provider.custom.field.apiKey.placeholder"),
            description: t("provider.custom.field.apiKey.description"),
            secure: true,
            disabled: busy,
        }),
        ui.col({ w: "full", gap: 8 }, [
            ui.text(t("provider.custom.models.label"), LABEL_TEXT),
            ...modelRows,
            ui.button({
                key: "models-add",
                text: t("provider.custom.models.add"),
                icon: "plus-small",
                variant: "ghost",
                size: "small",
                onPress: () => {
                    form.models.push(blankModel(form));
                    form.version++;
                    s.rev.Fire();
                },
            }),
        ]),
        ui.col({ w: "full", gap: 8 }, [
            ui.text(t("provider.custom.headers.label"), LABEL_TEXT),
            ...headerRows,
            ui.button({
                key: "headers-add",
                text: t("provider.custom.headers.add"),
                icon: "plus-small",
                variant: "ghost",
                size: "small",
                onPress: () => {
                    form.headers.push(blankHeader(form));
                    form.version++;
                    s.rev.Fire();
                },
            }),
        ]),
    ];

    return dialogBody(
        content,
        {
            title: t(editing ? "provider.custom.title.edit" : "provider.custom.title"),
            description: t("provider.custom.description.prefix").trim(),
        },
        footer(
            t("common.cancel"),
            busy ? t("common.saving") : t("common.submit"),
            s.closeDialog,
            save,
            busy,
        ),
    );
}

function validateExternal(form, s) {
    const t = s.t;
    const name = s.editors.name.Text().trim();
    const baseURL = s.editors.baseURL.Text().trim();
    const nameError = !name ? t("provider.custom.error.name.required") : undefined;
    const urlError = baseURL && !/^https?:\/\//.test(baseURL) ? t("provider.custom.error.baseURL.format") : undefined;
    const seenHeaders = new Set();
    const headerErrs = form.headers.map((header) => {
        const key = (header.keyEditor ? header.keyEditor.Text() : (header.key ?? "")).trim();
        const value = (header.valueEditor ? header.valueEditor.Text() : (header.value ?? "")).trim();
        if (!key && !value) return {};
        const ekey = !key
            ? t("provider.custom.error.required")
            : seenHeaders.has(key.toLowerCase())
              ? t("provider.custom.error.duplicate")
              : (seenHeaders.add(key.toLowerCase()), undefined);
        const evalue = !value ? t("provider.custom.error.required") : undefined;
        return { key: ekey, value: evalue };
    });
    const headersValid = headerErrs.every((e) => !e.key && !e.value);
    form.err = { name: nameError, baseURL: urlError };
    headerErrs.forEach((err, i) => (form.headers[i].err = err));
    form.version++;
    s.rev.Fire();
    if (nameError || urlError || !headersValid) return null;
    return {
        id: form.provider.id,
        name,
        ...(baseURL ? { baseURL } : {}),
        ...(s.editors.apiKey.Text().trim() ? { apiKey: s.editors.apiKey.Text().trim() } : {}),
        headers: Object.fromEntries(
            form.headers
                .map((h) => [
                    (h.keyEditor ? h.keyEditor.Text() : (h.key ?? "")).trim(),
                    (h.valueEditor ? h.valueEditor.Text() : (h.value ?? "")).trim(),
                ])
                .filter(([k, v]) => k && v),
        ),
    };
}

function renderExternalProviderForm(v, s) {
    const form = s.state.external;
    if (!form) return null;
    const t = s.t;
    const busy = !!s.state.busy.externalSave;
    const E = s.editors;

    const save = async () => {
        if (busy) return;
        const override = validateExternal(form, s);
        if (!override) return;
        s.state.busy.externalSave = true;
        s.rev.Fire();
        try {
            const res = await s.rpc("saveOverride", override);
            if (!res || !res.ok) {
                s.toastError(res);
                return;
            }
            const name = override.name ?? form.provider.name;
            s.Toast.Success(t("provider.saved.toast.title", { provider: name }), t("provider.saved.toast.description", { provider: name }));
            s.closeDialog();
            s.refresh();
        } catch (err) {
            s.toastError(err);
        } finally {
            s.state.busy.externalSave = false;
            s.rev.Fire();
        }
    };

    const headerRows = form.headers.map((header, i) =>
        ui.row({ key: `ext-header-row-${header.row}`, w: "full", gap: 8, align: "start" }, [
            ui.col({ w: "full", grow: 1, gap: 4 }, [
                ui.text(t("provider.custom.headers.key.label"), LABEL_TEXT),
                ui.field({
                    key: `ext-header-key-${header.row}`,
                    editor: header.keyEditor ?? (header.keyEditor = s.ctx.CreateEditor(header.key)),
                    w: "full",
                    size: "large",
                    dir: "ltr",
                    placeholder: t("provider.custom.headers.key.placeholder"),
                    invalid: !!header.err.key,
                }),
                header.err.key ? ui.text(header.err.key, ERROR_TEXT) : null,
            ]),
            ui.col({ w: "full", grow: 1, gap: 4 }, [
                ui.text(t("provider.custom.headers.value.label"), LABEL_TEXT),
                ui.field({
                    key: `ext-header-value-${header.row}`,
                    editor: header.valueEditor ?? (header.valueEditor = s.ctx.CreateEditor(header.value)),
                    w: "full",
                    size: "large",
                    dir: "ltr",
                    placeholder: t("provider.custom.headers.value.placeholder"),
                    invalid: !!header.err.value,
                }),
                header.err.value ? ui.text(header.err.value, ERROR_TEXT) : null,
            ]),
            ui.iconButton({
                key: `ext-header-remove-${header.row}`,
                icon: "trash",
                label: t("provider.custom.headers.remove"),
                variant: "ghost",
                disabled: form.headers.length <= 1,
                onPress: () => {
                    form.headers.splice(i, 1);
                    form.version++;
                    s.rev.Fire();
                },
            }),
        ]),
    );

    const content = [
        ui.text(t("provider.external.description"), DESC_TEXT),
        field("external-id", t("provider.custom.field.providerID.label"), s.editors.providerID, {
            disabled: true,
        }),
        field("external-name", t("provider.custom.field.name.label"), E.name, {
            placeholder: t("provider.custom.field.name.placeholder"),
            error: form.err.name,
            disabled: busy,
        }),
        field("external-url", t("provider.custom.field.baseURL.label"), E.baseURL, {
            placeholder: t("provider.custom.field.baseURL.placeholder"),
            description: t("provider.external.baseURL.description"),
            error: form.err.baseURL,
            disabled: busy,
        }),
        field("external-api-key", t("provider.custom.field.apiKey.label"), E.apiKey, {
            placeholder: t("provider.custom.field.apiKey.placeholder"),
            description: t("provider.custom.field.apiKey.description"),
            secure: true,
            disabled: busy,
        }),
        ui.col({ w: "full", gap: 8 }, [
            ui.text(t("provider.custom.headers.label"), LABEL_TEXT),
            ...headerRows,
            ui.button({
                key: "ext-headers-add",
                text: t("provider.custom.headers.add"),
                icon: "plus-small",
                variant: "ghost",
                size: "small",
                onPress: () => {
                    form.headers.push(blankHeader(form));
                    form.version++;
                    s.rev.Fire();
                },
            }),
        ]),
    ];

    return dialogBody(
        content,
        {
            title: t("provider.external.title.edit", { provider: form.provider.name }),
            description: t("provider.external.description"),
        },
        footer(
            t("common.cancel"),
            busy ? t("common.saving") : t("common.save"),
            s.closeDialog,
            save,
            busy,
        ),
    );
}

function renderAISTarActivation(v, s) {
    if (!s.state.aistarOpen) return null;
    const t = s.t;
    const busy = !!s.state.busy.aistarActivate;
    const E = s.editors;

    const activate = async () => {
        if (busy) return;
        const code = E.accessCode.Text().trim().toUpperCase();
        if (!/^[A-Z0-9]{16,20}$/.test(code)) {
            s.state.aistarError = t("aistar.activate.error.invalidCode");
            s.rev.Fire();
            return;
        }
        s.state.busy.aistarActivate = true;
        s.state.aistarError = null;
        s.rev.Fire();
        try {
            const res = await s.rpc("aiStarActivate", { accessCode: code });
            if (!res || !res.ok) {
                const msg = errorMessage(res);
                s.state.aistarError = t("aistar.activate.error.activationFailed", { message: msg });
                s.Toast.Error(s.state.aistarError);
                return;
            }
            s.Toast.Success(t("aistar.activate.success.title"), t("aistar.activate.success.description"));
            s.closeDialog();
            s.refresh();
        } catch (err) {
            const msg = errorMessage(err);
            s.state.aistarError = t("aistar.activate.error.activationFailed", { message: msg });
            s.Toast.Error(s.state.aistarError);
        } finally {
            s.state.busy.aistarActivate = false;
            s.rev.Fire();
        }
    };

    return dialogBody(
        [
            field("aistar-code", t("aistar.activate.accessCode.label"), E.accessCode, {
                placeholder: t("aistar.activate.accessCode.placeholder"),
                description: t("aistar.activate.accessCode.description"),
                error: s.state.aistarError,
                disabled: busy,
            }),
        ],
        {
            title: t("aistar.activate.title"),
            description: t("aistar.activate.description"),
        },
        footer(
            t("common.cancel"),
            busy ? t("aistar.activate.activating") : t("aistar.activate.button"),
            s.closeDialog,
            activate,
            busy,
        ),
    );
}

module.exports = {
    createProviderForm,
    createExternalProviderForm,
    renderProviderForm,
    renderExternalProviderForm,
    renderAISTarActivation,
};
