// A modal dialog over the settings overlay, as Zulip's
// dialog_widget.ts (Apache-2.0): a title, content, and a footer with
// Cancel and a submit button. Used to confirm destructive actions and
// for small forms, such as adding a linkifier.

import "./settings_dialog.css";

import type {JSX} from "@solidjs/web";
import {Show, createSignal, createUniqueId, onSettled} from "solid-js";

import {$t} from "../../i18n.ts";
import {HelpLink, SettingsButton, error_message} from "../settings_controls.tsx";

// For the forms in dialogs; see settings_controls.tsx. DialogError is
// the same, for the personal list sections, such as for a duplicate
// alert word.
export {SettingsFormError, SettingsFormError as DialogError} from "../settings_controls.tsx";

export function SettingsDialog(props: {
    title: string;
    // The help center article, as a (?) beside the title.
    help_url?: string;
    // Without them, the dialog only shows information, and its
    // footer has only the cancel button.
    submit_label?: string;
    // Rejects with the error to show in the dialog; resolves to
    // close, unless keep_open_on_submit is set.
    // Without it, the submit button only closes, as "Got it" does.
    on_submit?: () => Promise<unknown>;
    keep_open_on_submit?: boolean;
    // "danger" for a destructive action.
    submit_variant?: "brand" | "danger";
    // Such as while a form misses a required field.
    submit_disabled?: boolean;
    // Shows only information, with a Close button, even with a
    // submit_label, such as for users who may not change it.
    hide_submit?: boolean;
    // Such as "Close", for a dialog with nothing to cancel.
    cancel_label?: string;
    // More buttons or links, before the cancel button.
    footer_extra?: JSX.Element;
    on_close: () => void;
    // For a dialog over the message feed, in the look of the feed's
    // own dialogs rather than of the settings.
    over_feed?: boolean;
    // Only the submit button, for a dialog that has nothing to
    // cancel, such as one whose changes save at once.
    single_button?: boolean;
    // For a dialog that a stray click must not close for good.
    keep_open_on_backdrop_click?: boolean;
    children: JSX.Element;
}): JSX.Element {
    const title_id = createUniqueId();
    const [submitting, set_submitting] = createSignal(false);
    const [failure, set_failure] = createSignal<string | undefined>(undefined);
    let dialog: HTMLDialogElement | undefined;

    onSettled(() => {
        dialog?.showModal();
        // The browser focuses the first control, which may be a help
        // link before the first field.
        if (document.activeElement instanceof HTMLAnchorElement) {
            dialog
                ?.querySelector<HTMLElement>(
                    ":scope .settings-dialog-content :is(input, select, textarea):not(:disabled)",
                )
                ?.focus();
        }
        return () => {
            dialog?.close();
        };
    });

    const submit = async (): Promise<void> => {
        if (props.on_submit === undefined) {
            props.on_close();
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
            class={["settings-dialog", {"settings-dialog-over-feed": props.over_feed === true}]}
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
                if (
                    event.target === event.currentTarget &&
                    props.keep_open_on_backdrop_click !== true
                ) {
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
                    {props.footer_extra}
                    <Show when={props.single_button !== true}>
                        <SettingsButton
                            variant="neutral"
                            on_click={() => {
                                props.on_close();
                            }}
                        >
                            {props.cancel_label ??
                                (props.hide_submit === true
                                    ? $t({defaultMessage: "Close"})
                                    : $t({defaultMessage: "Cancel"}))}
                        </SettingsButton>
                    </Show>
                    <Show when={props.hide_submit !== true && props.submit_label}>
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
