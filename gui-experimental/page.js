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
    const { t, state, rev, editors, openForm, openExternalForm, openAISTarActivation, rpc, rpcResult, refresh, toastError } = s;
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
                toastSuccess(t("aistar.fetchModels.success", { count: rpcResult(res)?.count ?? 0 }));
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
                const result = rpcResult(res) ?? {};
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
                const result = rpcResult(res) ?? {};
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

    // `ui.markdown` `onLink` is the only link-click handler wired in desktop
    // 2.6.7/2.7.0 (`markdown.rs:262-278`); `ui.rich` `onLink` has no host handler.
    // `Links.Open` reaches `route_plugin_web_or_app_link` (`ui_bindings.rs:415`
    // → `dispatch.rs` → `links.rs`): in 2.7.0 non-tool plugin calls use
    // `LinkOpen::Click`, so the target follows `Settings > Browser > Open links in`
    // (OpenCode pane vs OS browser, Shift inverts); in 2.6.7 they used `Pane`.
    // `System.OpenExternal` is suppressed by CEF's popup blocker in both.
    const docsRow = ui.row({ gap: 4, align: "center", wrap: true }, [
        ui.text(t("provider.custom.description.prefix"), DESC_TEXT),
        ui.markdown({
            key: "provider-docs-link",
            source: `[${t("provider.custom.description.link")}](https://opencode.ai/docs/providers/#custom)`,
            size: "small",
            selectable: false,
            onLink: (ev) => s.Links.Open({ href: ev?.href || "https://opencode.ai/docs/providers/#custom" }),
        }),
        ui.text(t("provider.custom.description.suffix"), DESC_TEXT),
    ]);

    // Full bulk import through the native file picker (Workspace.PickFileAsync).
    // Desktop 2.6.7 may resolve PickFileAsync to null when Settings renders in a
    // non-window half; fall back to a native Dialog.PromptAsync path entry.
    const importFromPaths = async (paths) => {
        const body = { paths };
        if (typeof paths[0] === "string") body.path = paths[0];
        const res = await rpc("importProviders", body);
        if (!res || !res.ok) {
            toastError(res);
            return;
        }
        const result = rpcResult(res) ?? {};
        if (result.errors?.length) {
            toastError(result.errors.join("; "));
            return;
        }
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
    };

    // Full bulk import: the native file picker first, falling back to a native
    // path prompt when Desktop suppresses offscreen Win32 file dialogs (2.6.7
    // converts that failure into a silent null). Both paths enter importFromPath.
    const importFromFile = () =>
        run("import", async () => {
            let paths;
            try {
                paths = await s.Workspace.PickFileAsync({
                    title: t("provider.import.pickTitle"),
                    multiple: true,
                    extensions: ["json", "jsonc", "txt", "md"],
                });
                if (!paths || paths.length === 0) {
                    const path = await s.Dialog.PromptAsync({
                        title: t("provider.import.promptTitle"),
                        body: t("provider.import.promptBody"),
                        placeholder: t("provider.import.promptPlaceholder"),
                        confirmLabel: t("provider.import.button"),
                    });
                    if (!path || !path.trim()) return;
                    paths = [path.trim()];
                }
            } catch (err) {
                toastError(err);
                return;
            }
            try {
                await importFromPaths(paths);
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
