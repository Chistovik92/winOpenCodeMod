// Settings > Providers page: AI Star actions, custom providers and installed providers.
const { ui, ERROR_TEXT, EMPTY_TEXT, LABEL_TEXT, DESC_TEXT, LINK_TEXT, errorMessage } = require("./common.js");

const PROVIDER_ID = /^[a-z0-9][a-z0-9-_]*$/;

function actionRow(id, title, items) {
    return ui.settingsRow(
        { id, title },
        ui.row({ gap: 8, align: "center", wrap: true }, items),
    );
}

function providerRow(provider, s, t, onEdit, onDelete) {
    return ui.settingsRow(
        {
            id: `provider-${provider.id}`,
            title: provider.name,
            description: provider.id,
        },
        ui.row({ gap: 4, align: "center" }, [
            ui.button({
                key: `provider-edit-${provider.id}`,
                text: t("provider.list.edit"),
                icon: "edit",
                variant: "ghost",
                size: "small",
                onPress: onEdit,
            }),
            ui.button({
                key: `provider-delete-${provider.id}`,
                text: t("provider.list.delete"),
                icon: "trash",
                variant: "ghost",
                size: "small",
                onPress: onDelete,
            }),
        ]),
    );
}

function externalRow(provider, s, t, onEdit, onReset) {
    const kind = t(provider.kind === "custom" ? "provider.list.kind.custom" : "provider.list.kind.builtin");
    const desc = [provider.id, provider.baseURL, provider.overridden ? t("provider.list.overridden") : null]
        .filter(Boolean)
        .join(" \u00b7 ");
    const actions = [
        ui.button({
            key: `external-edit-${provider.id}`,
            text: t("provider.list.edit"),
            icon: "edit",
            variant: "ghost",
            size: "small",
            onPress: onEdit,
        }),
    ];
    if (provider.overridden) {
        actions.push(
            ui.button({
                key: `external-reset-${provider.id}`,
                text: t("provider.list.reset"),
                icon: "reset",
                variant: "ghost",
                size: "small",
                onPress: onReset,
            }),
        );
    }
    return ui.settingsRow(
        {
            id: `provider-external-${provider.id}`,
            title: provider.name,
            description: desc,
        },
        ui.row({ gap: 4, align: "center" }, [ui.badge({ text: kind }), ...actions]),
    );
}

function render(v, s) {
    const { t, state, rev, editors, openForm, openExternalForm, openAISTarActivation, rpc, refresh, toastError } = s;
    const busy = (name) => !!state.busy[name];
    const setBusy = (name, value) => {
        state.busy[name] = value;
        rev.Fire();
    };
    const toastSuccess = (title, description) => s.Toast.Success(title, description);

    const run = async (name, fn) => {
        if (busy(name)) return;
        setBusy(name, true);
        try {
            await fn();
        } finally {
            setBusy(name, false);
        }
    };

    const confirm = async (spec) => {
        try {
            return await s.Dialog.ConfirmAsync(spec);
        } catch {
            return false;
        }
    };

    const updateAISTarModels = () =>
        run("aistarModels", async () => {
            try {
                const res = await rpc("aiStarUpdateModels", {});
                if (!res || !res.ok) {
                    toastError(res);
                    return;
                }
                toastSuccess(t("aistar.fetchModels.success", { count: res.json?.count ?? 0 }));
                refresh();
            } catch (err) {
                toastError(err);
            }
        });

    const writeAISTarToConfig = () =>
        run("aistarWrite", async () => {
            try {
                const res = await rpc("aiStarWriteToConfig", {});
                if (!res || !res.ok) {
                    toastError(res);
                    return;
                }
                const result = res.json ?? {};
                toastSuccess(
                    t("aistar.writeToConfig.success"),
                    t(result.replaced ? "aistar.writeToConfig.success.replaced" : "aistar.writeToConfig.success.created", {
                        path: result.path ?? "",
                    }),
                );
            } catch (err) {
                toastError(err);
            }
        });

    const removeAISTarHardcodedModels = () =>
        run("aistarRemove", async () => {
            try {
                const res = await rpc("aiStarRemoveHardcodedModels", {});
                if (!res || !res.ok) {
                    toastError(res);
                    return;
                }
                const result = res.json ?? {};
                toastSuccess(
                    t("aistar.removeModels.success"),
                    t(result.removed ? "aistar.removeModels.success.removed" : "aistar.removeModels.success.none", {
                        path: result.path ?? "",
                    }),
                );
                refresh();
            } catch (err) {
                toastError(err);
            }
        });

    const remove = (provider) =>
        run(`remove-${provider.id}`, async () => {
            const ok = await confirm({
                title: t("provider.delete.confirm.title", { name: provider.name }),
                body: t("provider.delete.confirm.description"),
                confirmLabel: t("provider.list.delete"),
                destructive: true,
            });
            if (!ok) return;
            try {
                const res = await rpc("remove", { id: provider.id });
                if (!res || !res.ok) {
                    toastError(res);
                    return;
                }
                toastSuccess(
                    t("provider.deleted.toast.title", { provider: provider.name }),
                    t("provider.deleted.toast.description", { provider: provider.name }),
                );
                refresh();
            } catch (err) {
                toastError(err);
            }
        });

    const resetOverride = (provider) =>
        run(`reset-${provider.id}`, async () => {
            const ok = await confirm({
                title: t("provider.reset.confirm.title", { name: provider.name }),
                body: t("provider.reset.confirm.description"),
                confirmLabel: t("provider.list.reset"),
                destructive: true,
            });
            if (!ok) return;
            try {
                const res = await rpc("removeOverride", { id: provider.id });
                if (!res || !res.ok) {
                    toastError(res);
                    return;
                }
                toastSuccess(
                    t("provider.reset.toast.title", { provider: provider.name }),
                    t("provider.reset.toast.description", { provider: provider.name }),
                );
                refresh();
            } catch (err) {
                toastError(err);
            }
        });

    // `System.OpenExternal` is the browser launch in contract 1.23.
    // A link row is used here because `ui.text` supports `onLink`, not `ui.button`.
    const docsRow = ui.row({ gap: 4, align: "center", wrap: true }, [
        ui.text(t("provider.custom.description.prefix"), DESC_TEXT),
        ui.text(t("provider.custom.description.link"), {
            key: "provider-docs-link",
            ...LINK_TEXT,
            onLink: () => s.System.OpenExternal("https://opencode.ai/docs/providers/#custom-provider"),
        }),
        ui.text(t("provider.custom.description.suffix"), DESC_TEXT),
    ]);

    // Full bulk import through the native file picker (Workspace.PickFileAsync).
    const importFromFile = () =>
        run("import", async () => {
            let paths;
            try {
                paths = await s.Workspace.PickFileAsync({
                    title: t("provider.import.pickTitle"),
                    multiple: true,
                    extensions: ["json", "jsonc", "txt", "md"],
                });
            } catch (err) {
                toastError(err);
                return;
            }
            if (!paths || paths.length === 0) return;
            try {
                const res = await rpc("importProviders", { paths });
                if (!res || !res.ok) {
                    toastError(res);
                    return;
                }
                const result = res.json ?? {};
                const count = (result.added?.length ?? 0) + (result.updated?.length ?? 0) + (result.overridden?.length ?? 0);
                if (count === 0) {
                    s.Toast.Info(t("provider.import.empty.title"), t("provider.import.empty.description"));
                    return;
                }
                const parts = [
                    t("provider.import.success.description", {
                        added: result.added?.join(", ") || "—",
                        updated: result.updated?.join(", ") || "—",
                        overridden: result.overridden?.join(", ") || "—",
                    }),
                ];
                if (result.skipped?.length) parts.push(t("provider.import.skipped", { count: result.skipped.length }));
                if (result.errors?.length) parts.push(t("provider.import.failedFiles", { count: result.errors.length }));
                toastSuccess(t("provider.import.success.title", { count }), parts.join(" "));
                refresh();
            } catch (err) {
                toastError(err);
            }
        });

    const body = [];
    if (state.loading && state.data == null) {
        body.push(ui.loader({ key: "providers-loader", size: 20 }));
    } else {
        body.push(
            ui.settingsList({ key: "aistar-list", title: t("aistar.section.title") }, [
                ui.text(t("aistar.section.description"), { ...DESC_TEXT, mb: 8 }),
                actionRow("aistar-actions", t("aistar.section.title"), [
                    ui.button({
                        key: "aistar-activate",
                        text: t("aistar.activate.button"),
                        icon: "brain",
                        variant: "contrast",
                        loading: busy("aistarActivating"),
                        onPress: openAISTarActivation,
                    }),
                    ui.button({
                        key: "aistar-fetch-models",
                        text: t("aistar.fetchModels.button"),
                        icon: "refresh",
                        variant: "neutral",
                        loading: busy("aistarModels"),
                        onPress: () => void updateAISTarModels(),
                    }),
                    ui.button({
                        key: "aistar-write-config",
                        text: t("aistar.writeToConfig.button"),
                        icon: "open-file",
                        variant: "neutral",
                        loading: busy("aistarWrite"),
                        onPress: () => void writeAISTarToConfig(),
                    }),
                    ui.button({
                        key: "aistar-remove-models",
                        text: t("aistar.removeModels.button"),
                        icon: "trash",
                        variant: "neutral",
                        loading: busy("aistarRemove"),
                        onPress: () => void removeAISTarHardcodedModels(),
                    }),
                ]),
            ]),
        );

        const customRows = (state.data?.providers ?? []).map((provider) =>
            providerRow(provider, s, t, () => openForm(provider), () => void remove(provider)),
        );
        body.push(
            ui.settingsList({ key: "custom-providers-list", title: t("provider.list.section.custom") },
                customRows.length > 0 ? customRows : [ui.text(t("provider.list.empty"), EMPTY_TEXT)],
            ),
        );

        const externalRows = (state.data?.externalProviders ?? []).map((provider) =>
            externalRow(provider, s, t, () => openExternalForm(provider), () => void resetOverride(provider)),
        );
        body.push(
            ui.settingsList({ key: "external-providers-list", title: t("provider.list.section.external") },
                externalRows.length > 0 ? externalRows : [ui.text(t("provider.list.external.empty"), EMPTY_TEXT)],
            ),
        );
    }

    return ui.col({ key: "providers-page", w: "full", gap: 16, pad: 16 }, [
        ui.row({ key: "providers-actions", w: "full", gap: 8, align: "center" }, [
            ui.button({
                key: "providers-add",
                text: t("provider.list.add"),
                icon: "plus-small",
                variant: "contrast",
                onPress: () => openForm(),
            }),
            ui.button({
                key: "providers-import",
                text: t("provider.import.button"),
                icon: "open-file",
                variant: "neutral",
                loading: busy("import"),
                onPress: () => void importFromFile(),
            }),
            ui.spacer(),
            docsRow,
        ]),
        ...body,
    ]);
}

module.exports = { render, errorMessage, PROVIDER_ID };
