// A modal dialog over the settings overlay, as Zulip's
// dialog_widget.ts (Apache-2.0): a title, content, and a footer with
// Cancel and a submit button. Used to confirm destructive actions and
// for small forms, such as adding a linkifier.

import "./settings_dialog.css";

import type {JSX} from "@solidjs/web";
import {Show, createSignal, createUniqueId, onSettled} from "solid-js";

import {$t} from "../../i18n.ts";
import {SettingsButton, error_message} from "../settings_controls.tsx";

export function SettingsDialog(props: {
    title: string;
    // Without them, the dialog only shows information, and its
    // footer has only the cancel button.
    submit_label?: string;
    // Rejects with the error to show in the dialog; resolves to
    // close, unless keep_open_on_submit is set.
    on_submit?: () => Promise<unknown>;
    keep_open_on_submit?: boolean;
    // "danger" for a destructive action.
    submit_variant?: "brand" | "danger";
    submit_disabled?: boolean;
    // Such as "Close", for a dialog with nothing to cancel.
    cancel_label?: string;
    // More buttons or links, before the cancel button.
    footer_extra?: JSX.Element;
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
        if (props.on_submit === undefined) {
            return;
        }
        set_submitting(true);
        set_failure(undefined);
        try {
            await props.on_submit();
            if (props.keep_open_on_submit !== true) {
                props.on_close();
            }
        } catch (error) {
            set_failure(error_message(error));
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
                    {props.footer_extra}
                    <SettingsButton
                        variant="neutral"
                        on_click={() => {
                            props.on_close();
                        }}
                    >
                        {props.cancel_label ?? $t({defaultMessage: "Cancel"})}
                    </SettingsButton>
                    <Show when={props.submit_label}>
                        {(label) => (
                            <SettingsButton
                                variant={props.submit_variant ?? "brand"}
                                type="submit"
                                disabled={submitting() || props.submit_disabled === true}
                            >
                                {label()}
                            </SettingsButton>
                        )}
                    </Show>
                </div>
            </form>
        </dialog>
    );
}
