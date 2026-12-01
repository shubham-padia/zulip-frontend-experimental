// A modal dialog over the settings overlay, as Zulip's
// dialog_widget.ts (Apache-2.0): a title, content, and a footer with
// Cancel and a submit button. Used to confirm destructive actions and
// for small forms, such as adding a linkifier.

import "./settings_dialog.css";

import type {JSX} from "@solidjs/web";
import {Show, createSignal, createUniqueId, onSettled} from "solid-js";

import {$t} from "../../i18n.ts";
import {HelpLink, SettingsButton, error_message} from "../settings_controls.tsx";

// An error that on_submit throws for input the dialog rejects before
// any request, such as a duplicate; the dialog shows its message.
export class DialogError extends Error {
    override name = "DialogError";
}

export function SettingsDialog(props: {
    title: string;
    // The help center article, as a (?) beside the title.
    help_url?: string;
    submit_label: string;
    // "danger" for a destructive action.
    submit_variant?: "brand" | "danger";
    // Such as while a required field is empty.
    submit_disabled?: boolean;
    // Only the submit button, without Cancel, as for a dialog that
    // only shows something.
    single_button?: boolean;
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
            set_failure(error instanceof DialogError ? error.message : error_message(error));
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
                    void submit();
                }}
            >
                <div class="settings-dialog-header">
                    <h2 id={title_id} class="settings-dialog-title">
                        {props.title}
                    </h2>
                    <Show when={props.help_url}>{(url) => <HelpLink url={url()} />}</Show>
                </div>
                <div class="settings-dialog-content">{props.children}</div>
                <Show when={failure()}>
                    {(message) => (
                        <p class="settings-dialog-error" role="alert">
                            {message()}
                        </p>
                    )}
                </Show>
                <div class="settings-dialog-footer">
                    <Show when={props.single_button !== true}>
                        <SettingsButton
                            variant="neutral"
                            on_click={() => {
                                props.on_close();
                            }}
                        >
                            {$t({defaultMessage: "Cancel"})}
                        </SettingsButton>
                    </Show>
                    <SettingsButton
                        variant={props.submit_variant ?? "brand"}
                        type="submit"
                        disabled={submitting() || props.submit_disabled === true}
                    >
                        {props.submit_label}
                    </SettingsButton>
                </div>
            </form>
        </dialog>
    );
}
