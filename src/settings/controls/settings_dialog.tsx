// The shared form dialog, with what the settings' dialogs need: a
// link to the help center beside the title, the words for a change
// that could not be saved, and Esc that leaves the settings open.

import "./settings_dialog.css";

import type {JSX} from "@solidjs/web";

import {$t} from "../../i18n.ts";
import {FormDialog, focus_form} from "../../layout/dialog.tsx";

// For on_open: starts at the end of a text that the user chose to edit.
export function focus_text_end(dialog: HTMLDialogElement, input_id: string): void {
    const input = dialog.querySelector<HTMLInputElement | HTMLTextAreaElement>(
        `:scope #${CSS.escape(input_id)}`,
    );
    input?.focus();
    input?.setSelectionRange(input.value.length, input.value.length);
}

export function SettingsDialog(props: {
    class?: string;
    title: string;
    // The help center article, as a (?) beside the title.
    help_url?: string;
    // Without it, the dialog only shows information.
    submit_label?: string | undefined;
    // Rejects with the error to show in the dialog; resolves to
    // close, unless keep_open_on_submit is set.
    // Without it, the submit button only closes, as "Got it" does.
    on_submit?: () => Promise<unknown>;
    keep_open_on_submit?: boolean;
    // For an error with markup, such as a link.
    error?: JSX.Element;
    // "danger" for a destructive action.
    submit_variant?: "primary" | "danger";
    // Such as while a form misses a required field.
    submit_disabled?: boolean;
    // Shows only information, with a Close button, even with a
    // submit_label, such as for users who may not change it.
    hide_submit?: boolean;
    // Such as "Close", for a dialog with nothing to cancel.
    cancel_label?: string | undefined;
    // More buttons or links, before the cancel button.
    footer_extra?: JSX.Element;
    // Where the focus goes, if not to the first field.
    on_open?: (dialog: HTMLDialogElement) => void;
    on_close: () => void;
    on_drop_files?: (files: File[]) => void;
    // Only the submit button, for a dialog that has nothing to
    // cancel, such as one whose changes save at once.
    single_button?: boolean;
    children: JSX.Element;
}): JSX.Element {
    return (
        <FormDialog
            class={["settings-dialog", props.class]}
            title={props.title}
            help_url={props.help_url}
            submit_label={props.hide_submit === true ? undefined : props.submit_label}
            submit_variant={props.submit_variant}
            submit_disabled={props.submit_disabled}
            on_submit={props.on_submit}
            error={props.error}
            keep_open={props.keep_open_on_submit}
            failure_text={$t({defaultMessage: "Could not save the change."})}
            cancel_label={props.cancel_label}
            hide_cancel={props.single_button}
            footer_extra={props.footer_extra}
            on_key_down={(event) => {
                // Esc closes the dialog, not the settings overlay.
                if (event.key === "Escape") {
                    event.stopPropagation();
                }
            }}
            on_open={props.on_open ?? focus_form}
            on_close={props.on_close}
            {...(props.on_drop_files !== undefined && {on_drop_files: props.on_drop_files})}
        >
            {props.children}
        </FormDialog>
    );
}
