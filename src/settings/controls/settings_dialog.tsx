// A modal dialog over the settings overlay, as Zulip's
// dialog_widget.ts (Apache-2.0): a title, content, and a footer with
// Cancel and a submit button. Used to confirm destructive actions and
// for small forms, such as adding a linkifier.

import "./settings_dialog.css";

import type {JSX} from "@solidjs/web";
import {Show, createSignal, createUniqueId, onSettled} from "solid-js";

import {$t} from "../../i18n.ts";
import {SettingsButton, error_message} from "../settings_controls.tsx";

// A problem the form found before sending anything, such as a
// missing field. The dialog shows its message.
export class SettingsFormError extends Error {
    constructor(message: string) {
        super(message);
        this.name = "SettingsFormError";
    }
}

export function SettingsDialog(props: {
    title: string;
    submit_label: string;
    // "danger" for a destructive action.
    submit_variant?: "brand" | "danger";
    // Such as while a form misses a required field.
    submit_disabled?: boolean;
    // Without, the dialog only shows information, with a Close button.
    hide_submit?: boolean;
    // Rejects with the error to show in the dialog; resolves to close.
    on_submit: () => Promise<unknown>;
    on_close: () => void;
    children: JSX.Element;
}): JSX.Element {
    const title_id = createUniqueId();
    const [submitting, set_submitting] = createSignal(false);
    const [failure, set_failure] = createSignal<string | undefined>(undefined);
    let dialog: HTMLDialogElement | undefined;

    onSettled(() => {
        dialog?.showModal();
        return () => {
            dialog?.close();
        };
    });

    const submit = async (): Promise<void> => {
        set_submitting(true);
        set_failure(undefined);
        try {
            await props.on_submit();
            props.on_close();
        } catch (error) {
            set_failure(error instanceof SettingsFormError ? error.message : error_message(error));
        } finally {
            set_submitting(false);
        }
    };

    return (
        <dialog
            ref={(element) => {
                dialog = element;
            }}
            class="settings-dialog"
            aria-labelledby={title_id}
            onCancel={(event) => {
                // Esc closes the dialog, not the settings overlay.
                event.preventDefault();
                event.stopPropagation();
                props.on_close();
            }}
            onKeyDown={(event) => {
                if (event.key === "Escape") {
                    event.stopPropagation();
                }
            }}
            onClick={(event) => {
                if (event.target === event.currentTarget) {
                    props.on_close();
                }
            }}
        >
            <form
                class="settings-dialog-form"
                onSubmit={(event) => {
                    event.preventDefault();
                    if (props.hide_submit !== true && props.submit_disabled !== true) {
                        void submit();
                    }
                }}
            >
                <h2 id={title_id} class="settings-dialog-title">
                    {props.title}
                </h2>
                <div class="settings-dialog-content">{props.children}</div>
                <Show when={failure()}>
                    {(message) => (
                        <p class="settings-dialog-error" role="alert">
                            {message()}
                        </p>
                    )}
                </Show>
                <div class="settings-dialog-footer">
                    <SettingsButton
                        variant="neutral"
                        on_click={() => {
                            props.on_close();
                        }}
                    >
                        {props.hide_submit === true
                            ? $t({defaultMessage: "Close"})
                            : $t({defaultMessage: "Cancel"})}
                    </SettingsButton>
                    <Show when={props.hide_submit !== true}>
                        <SettingsButton
                            variant={props.submit_variant ?? "brand"}
                            type="submit"
                            disabled={submitting() || props.submit_disabled === true}
                        >
                            {props.submit_label}
                        </SettingsButton>
                    </Show>
                </div>
            </form>
        </dialog>
    );
}
