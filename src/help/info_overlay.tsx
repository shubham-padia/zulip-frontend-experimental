// The keyboard shortcuts overlay, which ? opens, as zulip/zulip's
// info overlay (Apache-2.0), in Frosted's dialog look.

import "./info_overlay.css";

import type {JSX} from "@solidjs/web";
import type {Accessor} from "solid-js";
import {createEffect, createSignal, createUniqueId} from "solid-js";

import {KeyboardShortcutsList} from "../hotkeys/keyboard_shortcuts.tsx";
import {$t} from "../i18n.ts";
import {CloseIcon} from "../icons.tsx";
import type {AppState} from "../state/types.ts";

export type KeyboardShortcutsOverlay = {
    is_open: Accessor<boolean>;
    set_open: (open: boolean) => void;
};

const overlays_by_state = new WeakMap<AppState, KeyboardShortcutsOverlay>();

// Whether the overlay is open, shared by the session's components,
// such as the help menu and the ? key.
export function keyboard_shortcuts_overlay(state: AppState): KeyboardShortcutsOverlay {
    let overlay = overlays_by_state.get(state);
    if (overlay === undefined) {
        const [is_open, set_open] = createSignal(false);
        overlay = {
            is_open,
            set_open(open) {
                set_open(open);
            },
        };
        overlays_by_state.set(state, overlay);
    }
    return overlay;
}

export function KeyboardShortcutsDialog(props: {overlay: KeyboardShortcutsOverlay}): JSX.Element {
    const title_id = createUniqueId();
    let dialog: HTMLDialogElement | undefined;

    createEffect(
        () => props.overlay.is_open(),
        (open) => {
            if (dialog === undefined) {
                return;
            }
            if (open && !dialog.open) {
                dialog.showModal();
            } else if (!open && dialog.open) {
                dialog.close();
            }
        },
    );

    return (
        <dialog
            ref={(element) => {
                dialog = element;
            }}
            class="keyboard-shortcuts"
            aria-labelledby={title_id}
            onClose={() => {
                props.overlay.set_open(false);
            }}
            onClick={(event) => {
                // A click on the backdrop, outside the dialog's box.
                if (event.target === event.currentTarget) {
                    props.overlay.set_open(false);
                }
            }}
            onKeyDown={(event) => {
                // As in Zulip, ? closes the overlay too.
                if (event.key === "?") {
                    event.preventDefault();
                    props.overlay.set_open(false);
                }
            }}
        >
            <div class="keyboard-shortcuts-box">
                <div class="keyboard-shortcuts-header">
                    <h2 id={title_id} class="keyboard-shortcuts-title">
                        {$t({defaultMessage: "Keyboard shortcuts"})}
                    </h2>
                    <button
                        type="button"
                        class="keyboard-shortcuts-close"
                        aria-label={$t({defaultMessage: "Close"})}
                        title={$t({defaultMessage: "Close"})}
                        onClick={() => {
                            props.overlay.set_open(false);
                        }}
                    >
                        <CloseIcon class="keyboard-shortcuts-close-icon" />
                    </button>
                </div>
                <KeyboardShortcutsList />
            </div>
        </dialog>
    );
}
