// The notice for a keyboard shortcut that Zulip replaced, as
// zulip/zulip's web/src/deprecated_feature_notice.ts (Apache-2.0):
// pressing the old key once shows which key does it now. Each
// notice shows once per browser, as Zulip remembers them in
// localStorage, under the same key, so that a notice seen in the web
// app does not show again here.

import "../popovers/view_confirm_dialog.css";

import type {JSX} from "@solidjs/web";
import {Portal} from "@solidjs/web";
import {Show, createSignal, createUniqueId, onSettled} from "solid-js";
import * as z from "zod/mini";

import {$t} from "../i18n.ts";

// The replaced shortcuts, by their names in the web app's notices.
export type DeprecatedHotkey = "Shift + C" | "Shift + S";

const replacements: Record<DeprecatedHotkey, string> = {
    "Shift + C": "X",
    "Shift + S": "S",
};

export const SHOWN_NOTICES_STORAGE_KEY = "shown_deprecation_notices";

const shown_notices_schema = z.array(z.string());

function load_shown_notices(): string[] {
    try {
        const text = localStorage.getItem(SHOWN_NOTICES_STORAGE_KEY);
        if (text === null) {
            return [];
        }
        const result = shown_notices_schema.safeParse(JSON.parse(text));
        return result.success ? result.data : [];
    } catch {
        // Storage may be blocked, or hold something else.
        return [];
    }
}

// Notices shown while storage is blocked, which then show once per
// page load.
let shown_this_session: string[] = [];

function mark_shown(key: DeprecatedHotkey): void {
    shown_this_session = [...new Set([...load_shown_notices(), ...shown_this_session, key])];
    try {
        localStorage.setItem(SHOWN_NOTICES_STORAGE_KEY, JSON.stringify(shown_this_session));
    } catch {
        // See above.
    }
}

const [notice, set_notice] = createSignal<DeprecatedHotkey | undefined>(undefined);

// Shows the notice for a replaced shortcut, unless it showed before.
export function maybe_show_deprecation_notice(key: DeprecatedHotkey): void {
    if (load_shown_notices().includes(key) || shown_this_session.includes(key)) {
        return;
    }
    mark_shown(key);
    set_notice(key);
}

export function clear_deprecation_notices_for_testing(): void {
    shown_this_session = [];
    set_notice(undefined);
}

function NoticeDialog(props: {hotkey: DeprecatedHotkey}): JSX.Element {
    const title_id = createUniqueId();
    let dialog: HTMLDialogElement | undefined;
    const previous_focus = document.activeElement;
    function close(): void {
        set_notice(undefined);
        if (previous_focus instanceof HTMLElement && previous_focus.isConnected) {
            previous_focus.focus({preventScroll: true});
        }
    }
    onSettled(() => {
        try {
            dialog?.showModal();
        } catch {
            // Without showModal, as in the unit tests' DOM, it opens
            // in place.
            if (dialog !== undefined) {
                dialog.open = true;
            }
        }
        // As Zulip's focus_submit_on_open.
        dialog?.querySelector<HTMLElement>(".view-confirm-submit")?.focus();
        return () => {
            dialog?.close();
        };
    });
    return (
        <dialog
            ref={(element) => {
                dialog = element;
            }}
            class="view-confirm-dialog deprecation-notice-dialog"
            aria-labelledby={title_id}
            onCancel={(event) => {
                event.preventDefault();
                close();
            }}
            onClick={(event) => {
                if (event.target === event.currentTarget) {
                    close();
                }
            }}
        >
            <form
                class="view-confirm-form"
                onSubmit={(event) => {
                    event.preventDefault();
                    close();
                }}
            >
                <h2 id={title_id} class="view-confirm-title">
                    {$t({defaultMessage: "Deprecation notice"})}
                </h2>
                <p class="view-confirm-text">
                    {$t(
                        {
                            defaultMessage:
                                'We\'ve replaced the "{originalHotkey}" hotkey with "{replacementHotkey}" to make this common shortcut easier to trigger.',
                        },
                        {
                            originalHotkey: props.hotkey,
                            replacementHotkey: replacements[props.hotkey],
                        },
                    )}
                </p>
                <div class="view-confirm-buttons">
                    <button type="submit" class="view-confirm-button view-confirm-submit">
                        {$t({defaultMessage: "Got it"})}
                    </button>
                </div>
            </form>
        </dialog>
    );
}

export function DeprecationNoticeDialog(): JSX.Element {
    return (
        <Show when={notice()} keyed>
            {(hotkey) => (
                <Portal>
                    <NoticeDialog hotkey={hotkey} />
                </Portal>
            )}
        </Show>
    );
}
