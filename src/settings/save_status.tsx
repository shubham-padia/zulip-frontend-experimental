// The status of the last change that a part of the settings saved.
// Personal settings save each change at once, and show it beside the
// title.

import "./settings_controls.css";

import type {JSX} from "@solidjs/web";
import {Match, Switch, createSignal, onCleanup} from "solid-js";

import {error_text} from "../api/error_text.ts";
import {$t} from "../i18n.ts";

// The status of the last change a subsection saved.
export type SaveStatus =
    {kind: "idle"} | {kind: "saving"} | {kind: "saved"} | {kind: "failed"; message: string};

export function error_message(error: unknown): string {
    return error_text(error, $t({defaultMessage: "Could not save the change."}));
}

// For a list whose new order was not saved.
export function order_failure(error: string): string {
    return $t({defaultMessage: "Could not change the order: {error}"}, {error});
}

// How long "Saved" shows, about as in the web app.
const SAVED_SHOWN_MS = 1000;

// Runs a save and reports its status, for SaveStatusIndicator. A
// newer save replaces the status of an older one still running.
export function create_save_status(): {
    status: () => SaveStatus;
    // describe_failure puts the reason in a sentence that says what
    // failed, where the place of the status does not tell.
    run: (
        save: () => Promise<unknown>,
        describe_failure?: (error: string) => string,
    ) => Promise<boolean>;
    // For a change that was saved elsewhere, such as in a dialog.
    show_saved: () => void;
    // For a change that was given up, with the error it had.
    clear: () => void;
} {
    const [status, set_status] = createSignal<SaveStatus>({kind: "idle"});
    let generation = 0;
    let saved_timer: ReturnType<typeof setTimeout> | undefined;
    onCleanup(() => {
        clearTimeout(saved_timer);
    });
    function show_saved(): void {
        clearTimeout(saved_timer);
        set_status({kind: "saved"});
        saved_timer = setTimeout(() => {
            set_status({kind: "idle"});
        }, SAVED_SHOWN_MS);
    }
    return {
        status,
        show_saved,
        clear() {
            clearTimeout(saved_timer);
            set_status({kind: "idle"});
        },
        async run(save, describe_failure = (error) => error) {
            clearTimeout(saved_timer);
            generation += 1;
            const current = generation;
            set_status({kind: "saving"});
            try {
                await save();
                if (current === generation) {
                    show_saved();
                }
                return true;
            } catch (error) {
                if (current === generation) {
                    set_status({kind: "failed", message: describe_failure(error_message(error))});
                }
                return false;
            }
        },
    };
}

// Why the last change was not saved, for a FailureBanner.
export function save_failure(status: SaveStatus): string | undefined {
    return status.kind === "failed" ? status.message : undefined;
}

export function SaveStatusIndicator(props: {
    status: SaveStatus;
    // Where a FailureBanner says why a change was not saved.
    has_banner?: boolean;
}): JSX.Element {
    return (
        <span class="settings-save-status" role="status">
            <Switch>
                <Match when={props.status.kind === "saving"}>
                    <span class="settings-save-status-saving">
                        {$t({defaultMessage: "Saving…"})}
                    </span>
                </Match>
                <Match when={props.status.kind === "saved"}>
                    <span class="settings-save-status-saved">{$t({defaultMessage: "Saved"})}</span>
                </Match>
                <Match when={props.has_banner !== true && save_failure(props.status)}>
                    {(message) => <span class="settings-save-status-failed">{message()}</span>}
                </Match>
            </Switch>
        </span>
    );
}
