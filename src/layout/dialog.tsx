// The app's dialogs, as zulip/zulip's dialog_widget.ts (Apache-2.0)
// in Frosted's look. Dialog has a title and a close button, for
// showing something. FormDialog has a submit button and Cancel, for
// a form or for confirming an action.

import "../controls/field.css";
import "./dialog.css";

import type {JSX} from "@solidjs/web";
import {Show, createSignal, createUniqueId, omit} from "solid-js";

import {error_text} from "../api/error_text.ts";
import {Button} from "../controls/button.tsx";
import {HelpLink} from "../controls/help_link.tsx";
import {IconButton} from "../controls/icon_button.tsx";
import {Spinner} from "../controls/spinner.tsx";
import {$t} from "../i18n.ts";
import {CloseIcon} from "../icons.tsx";
import {on_leave_view} from "../routing/on_leave_view.ts";

import type {ModalProps} from "./modal.tsx";
import {Modal} from "./modal.tsx";

export type DialogProps = Omit<ModalProps, "label" | "labelled_by"> & {
    title: JSX.Element;
    // The article about it in the help center, as a (?) beside the title.
    help_url?: string | undefined;
};

// Its children are the content, in a DialogBody if it needs no
// layout of its own.
export function Dialog(props: DialogProps): JSX.Element {
    const title_id = createUniqueId();
    const modal_props = omit(props, "title", "help_url", "class", "children");
    // As the web app's hashchange.ts, which closes the open modal.
    on_leave_view(() => {
        props.on_close();
    });
    return (
        <Modal {...modal_props} class={["dialog", props.class]} labelled_by={title_id}>
            <div class="dialog-header">
                <div class="dialog-heading">
                    <h2 id={title_id} class="dialog-title">
                        {props.title}
                    </h2>
                    <Show when={props.help_url}>{(url) => <HelpLink url={url()} />}</Show>
                </div>
                <IconButton
                    class="dialog-close"
                    label={$t({defaultMessage: "Close"})}
                    icon={CloseIcon}
                    size="large"
                    onClick={() => {
                        props.on_close();
                    }}
                />
            </div>
            {props.children}
        </Modal>
    );
}

export function DialogBody(props: {class?: string; children: JSX.Element}): JSX.Element {
    return <div class={["dialog-body", props.class]}>{props.children}</div>;
}

export function DialogError(props: {children: JSX.Element}): JSX.Element {
    return (
        <p class="dialog-error" role="alert">
            {props.children}
        </p>
    );
}

export type FormDialogProps = DialogProps & {
    // Without it, the dialog only shows something, and its button is
    // Close.
    submit_label?: string | undefined;
    // What the button says instead, beside a spinner, while it works.
    busy_label?: string | undefined;
    // "danger" for what destroys something.
    submit_variant?: "primary" | "danger" | undefined;
    submit_disabled?: boolean | undefined;
    // Its tooltip while it is disabled.
    submit_disabled_reason?: string | undefined;
    // The dialog closes when it returns, or shows the error it throws
    // or rejects with. Without it, the button only closes, as "Got
    // it" does.
    on_submit?: (() => unknown) | undefined;
    // Leaves closing to on_submit, or to the user.
    keep_open?: boolean | undefined;
    // What to say if the server gives no reason.
    failure_text?: string;
    // An error found before sending anything.
    error?: JSX.Element;
    cancel_label?: string | undefined;
    // For a dialog that has nothing to cancel, such as a notice.
    hide_cancel?: boolean | undefined;
    // Before the buttons, such as a link to the help center.
    footer_extra?: JSX.Element;
};

// The first field, which may be a dropdown, or the submit button, which
// Enter then presses. The browser would focus the close button.
export function focus_form(dialog: HTMLDialogElement): void {
    const target =
        dialog.querySelector<HTMLElement>(
            ":scope .dialog-body :is(input:not([type=file]), select, textarea, [aria-haspopup=listbox]):not(:disabled)",
        ) ?? dialog.querySelector<HTMLElement>(":scope .dialog-submit");
    target?.focus();
}

// For a dialog that only confirms something, whatever fields it has.
export function focus_submit(dialog: HTMLDialogElement): void {
    dialog.querySelector<HTMLElement>(":scope .dialog-submit")?.focus();
}

export function FormDialog(props: FormDialogProps): JSX.Element {
    const [submitting, set_submitting] = createSignal(false);
    const [failure, set_failure] = createSignal<string | undefined>(undefined);
    const error = (): JSX.Element => props.error ?? failure();
    const dialog_props = omit(
        props,
        "submit_label",
        "busy_label",
        "submit_variant",
        "submit_disabled",
        "submit_disabled_reason",
        "on_submit",
        "keep_open",
        "failure_text",
        "error",
        "cancel_label",
        "hide_cancel",
        "footer_extra",
        "children",
    );

    const submit = async (): Promise<void> => {
        if (props.on_submit === undefined) {
            props.on_close();
            return;
        }
        set_submitting(true);
        set_failure(undefined);
        try {
            await props.on_submit();
            if (props.keep_open !== true) {
                props.on_close();
            }
        } catch (error_) {
            set_failure(error_text(error_, props.failure_text));
        } finally {
            set_submitting(false);
        }
    };

    return (
        <Dialog on_open={focus_form} {...dialog_props}>
            <form
                class="dialog-form"
                onInput={() => {
                    set_failure(undefined);
                }}
                onSubmit={(event) => {
                    event.preventDefault();
                    if (
                        props.submit_label !== undefined &&
                        props.submit_disabled !== true &&
                        !submitting()
                    ) {
                        void submit();
                    }
                }}
            >
                <DialogBody>{props.children}</DialogBody>
                <Show when={error()}>{(content) => <DialogError>{content()}</DialogError>}</Show>
                <div class="dialog-footer">
                    {props.footer_extra}
                    <Show when={props.hide_cancel !== true}>
                        <Button
                            variant="secondary"
                            class="dialog-cancel"
                            onClick={() => {
                                props.on_close();
                            }}
                        >
                            {props.cancel_label ??
                                (props.submit_label === undefined
                                    ? $t({defaultMessage: "Close"})
                                    : $t({defaultMessage: "Cancel"}))}
                        </Button>
                    </Show>
                    <Show when={props.submit_label}>
                        {(label) => (
                            <Button
                                variant={props.submit_variant ?? "primary"}
                                type="submit"
                                class="dialog-submit"
                                disabled={props.submit_disabled}
                                data-tooltip={
                                    props.submit_disabled === true
                                        ? props.submit_disabled_reason
                                        : undefined
                                }
                                // Disabling it would lose its focus.
                                aria-disabled={submitting() ? "true" : undefined}
                            >
                                <Show when={props.busy_label} fallback={label()}>
                                    {(busy_label) => (
                                        <>
                                            <Spinner small />
                                            {busy_label()}
                                        </>
                                    )}
                                </Show>
                            </Button>
                        )}
                    </Show>
                </div>
            </form>
        </Dialog>
    );
}
