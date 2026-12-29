// Helpers shared by the window half's page and dialogs.
const ui = require("@opencode/ui");

const ERROR_TEXT = {
    size: 12,
    weight: "regular",
    lineHeight: 16,
    color: "status-danger",
    role: "alert",
    wrap: true,
};
const LABEL_TEXT = {
    size: 12,
    weight: "medium",
    lineHeight: 16,
    color: "text-chrome",
};
const DESC_TEXT = {
    size: 12,
    weight: "regular",
    lineHeight: 16,
    color: "text-muted",
    wrap: true,
};
const EMPTY_TEXT = {
    size: 13,
    weight: "regular",
    lineHeight: 20,
    color: "text-muted",
};
const LINK_TEXT = {
    size: 12,
    weight: "regular",
    lineHeight: 16,
    color: "accent",
    cursor: "pointer",
    onLink: () => {},
};

function errorMessage(err) {
    if (err == null) return "Unknown error";
    if (typeof err === "string") return err;
    if (typeof err === "object") {
        if (typeof err.error === "string" && err.error) return err.error;
        if (typeof err.message === "string" && err.message) return err.message;
    }
    return String(err);
}

function field(key, label, editor, opts = {}) {
    const items = [
        ui.text(label, { key: `${key}-label`, ...LABEL_TEXT }),
        ui.field({
            key: `${key}-input`,
            editor,
            w: "full",
            size: "large",
            dir: "ltr",
            label,
            placeholder: opts.placeholder,
            invalid: !!opts.error,
            disabled: !!opts.disabled,
            readOnly: !!opts.readOnly,
            secure: !!opts.secure,
            ...(opts.onSubmit ? { onSubmit: opts.onSubmit } : {}),
        }),
    ];
    if (opts.error) {
        items.push(ui.text(opts.error, { key: `${key}-error`, ...ERROR_TEXT }));
    } else if (opts.description) {
        items.push(ui.text(opts.description, { key: `${key}-desc`, ...DESC_TEXT }));
    }
    return ui.col({ key: `${key}-col`, w: "full", gap: 4 }, items);
}

function footer(cancelText, submitText, onCancel, onSubmit, busy) {
    return ui.row({ key: "form-footer", w: "full", gap: 8, align: "center", justify: "end", pt: 8 }, [
        ui.button({ key: "form-cancel", text: cancelText, variant: "neutral", disabled: !!busy, onPress: onCancel }),
        ui.button({
            key: "form-submit",
            text: submitText,
            variant: "contrast",
            loading: !!busy,
            disabled: !!busy,
            onPress: onSubmit,
        }),
    ]);
}

function dialogBody(content, header, foot) {
    return ui.col({ key: "dialog-root", w: "full", h: "full", gap: 0, shrink: true, minH: 0 }, [
        ui.col({ key: "dialog-header", w: "full", shrink: false }, [ui.dialogHeader(header)]),
        ui.col({ key: "dialog-body", w: "full", px: 16, gap: 16, shrink: true, minH: 0, scrollY: true }, content),
        ui.box({ key: "dialog-divider", w: "full", h: 1, opacity: 0.5, fill: "border-strong", shrink: false }),
        ui.row({ key: "dialog-footer", w: "full", pad: 16, shrink: false }, [foot]),
    ]);
}

module.exports = {
    ERROR_TEXT,
    LABEL_TEXT,
    DESC_TEXT,
    EMPTY_TEXT,
    LINK_TEXT,
    ui,
    errorMessage,
    field,
    footer,
    dialogBody,
};
