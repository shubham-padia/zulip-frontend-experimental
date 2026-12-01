// The keyboard shortcuts overlay, which ? opens, as zulip/zulip's
// keyboard_shortcuts.hbs (Apache-2.0), in Frosted's dialog look. It
// lists the shortcuts this client has.

import "./keyboard_shortcuts.css";

import type {JSX} from "@solidjs/web";
import type {Accessor} from "solid-js";
import {For, createEffect, createSignal, createUniqueId} from "solid-js";

import {has_mac_keyboard} from "../compose/compose_textarea.ts";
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

// A shortcut's ways to press it, each a list of keys pressed
// together.
type Shortcut = {description: () => string; keys: string[][]};

type ShortcutSection = {title: () => string; shortcuts: Shortcut[]};

const sections: ShortcutSection[] = [
    {
        title: () => $t({defaultMessage: "The basics"}),
        shortcuts: [
            {description: () => $t({defaultMessage: "Reply to message"}), keys: [["Enter"], ["R"]]},
            {description: () => $t({defaultMessage: "New channel message"}), keys: [["C"]]},
            {description: () => $t({defaultMessage: "New direct message"}), keys: [["X"]]},
            {
                description: () => $t({defaultMessage: "Cancel compose and save draft"}),
                keys: [["Esc"]],
            },
            {description: () => $t({defaultMessage: "View drafts"}), keys: [["D"]]},
            {description: () => $t({defaultMessage: "Next message"}), keys: [["↓"], ["J"]]},
            {
                description: () => $t({defaultMessage: "Last message"}),
                keys: [["End"], ["Shift", "G"]],
            },
            {description: () => $t({defaultMessage: "Next unread topic"}), keys: [["N"]]},
            {
                description: () => $t({defaultMessage: "Next unread followed topic"}),
                keys: [["Shift", "N"]],
            },
            {
                description: () => $t({defaultMessage: "Next unread DM conversation"}),
                keys: [["P"]],
            },
            {description: () => $t({defaultMessage: "Initiate a search"}), keys: [["/"]]},
            {description: () => $t({defaultMessage: "Filter users"}), keys: [["W"]]},
            {description: () => $t({defaultMessage: "Set status"}), keys: [["Shift", "Y"]]},
            {description: () => $t({defaultMessage: "Show keyboard shortcuts"}), keys: [["?"]]},
            {description: () => $t({defaultMessage: "Go to your home view"}), keys: [["Esc"]]},
        ],
    },
    {
        title: () => $t({defaultMessage: "Scrolling"}),
        shortcuts: [
            {description: () => $t({defaultMessage: "Previous message"}), keys: [["↑"], ["K"]]},
            {description: () => $t({defaultMessage: "Next message"}), keys: [["↓"], ["J"]]},
            {
                description: () => $t({defaultMessage: "Scroll up"}),
                keys: [["PgUp"], ["Shift", "K"], ["Shift", "Space"]],
            },
            {
                description: () => $t({defaultMessage: "Scroll down"}),
                keys: [["PgDn"], ["Shift", "J"], ["Space"]],
            },
            {
                description: () => $t({defaultMessage: "Last message"}),
                keys: [["End"], ["Shift", "G"]],
            },
            {description: () => $t({defaultMessage: "First message"}), keys: [["Home"]]},
        ],
    },
    {
        title: () => $t({defaultMessage: "Navigation"}),
        shortcuts: [
            {
                description: () => $t({defaultMessage: "Go to topic or DM conversation"}),
                keys: [["S"]],
            },
            {
                description: () => $t({defaultMessage: "Go to channel feed from topic view"}),
                keys: [["S"]],
            },
            {
                description: () => $t({defaultMessage: "Go to direct message feed"}),
                keys: [["Shift", "P"]],
            },
            {description: () => $t({defaultMessage: "Go to next unread topic"}), keys: [["N"]]},
            {
                description: () => $t({defaultMessage: "Go to next unread followed topic"}),
                keys: [["Shift", "N"]],
            },
            {
                description: () => $t({defaultMessage: "Go to next unread direct message"}),
                keys: [["P"]],
            },
            {description: () => $t({defaultMessage: "Go to combined feed"}), keys: [["A"]]},
            {description: () => $t({defaultMessage: "Filter left sidebar"}), keys: [["Q"]]},
        ],
    },
    {
        title: () => $t({defaultMessage: "Drafts"}),
        shortcuts: [
            {description: () => $t({defaultMessage: "View drafts"}), keys: [["D"]]},
            {description: () => $t({defaultMessage: "Edit selected draft"}), keys: [["Enter"]]},
            {
                description: () => $t({defaultMessage: "Delete selected draft"}),
                keys: [["Backspace"]],
            },
        ],
    },
    {
        title: () => $t({defaultMessage: "Composing messages"}),
        shortcuts: [
            {description: () => $t({defaultMessage: "New channel message"}), keys: [["C"]]},
            {description: () => $t({defaultMessage: "New direct message"}), keys: [["X"]]},
            {description: () => $t({defaultMessage: "Reply to message"}), keys: [["Enter"], ["R"]]},
            {
                description: () => $t({defaultMessage: "Reply directly to sender"}),
                keys: [["Shift", "R"]],
            },
            {
                description: () => $t({defaultMessage: "Toggle preview mode"}),
                keys: [["Alt", "P"]],
            },
            {
                description: () => $t({defaultMessage: "Cancel compose and save draft"}),
                keys: [["Esc"]],
            },
        ],
    },
    {
        title: () => $t({defaultMessage: "Message actions"}),
        shortcuts: [
            {
                description: () => $t({defaultMessage: "Edit selected message or view source"}),
                keys: [["E"]],
            },
            {
                description: () => $t({defaultMessage: "View read receipts"}),
                keys: [["Shift", "V"]],
            },
            {description: () => $t({defaultMessage: "Move messages"}), keys: [["M"]]},
            {description: () => $t({defaultMessage: "Show message actions"}), keys: [["I"]]},
            {
                description: () => $t({defaultMessage: "Star selected message"}),
                keys: [["Ctrl", "S"]],
            },
            {description: () => $t({defaultMessage: "React with 👍"}), keys: [["+"]]},
            {
                description: () => $t({defaultMessage: "Toggle first emoji reaction"}),
                keys: [["="]],
            },
            {description: () => $t({defaultMessage: "Add emoji reaction"}), keys: [[":"]]},
            {description: () => $t({defaultMessage: "Quote message"}), keys: [[">"]]},
            {
                description: () => $t({defaultMessage: "Mark as unread from selected message"}),
                keys: [["Shift", "U"]],
            },
            {description: () => $t({defaultMessage: "Toggle topic mute"}), keys: [["Shift", "M"]]},
            {
                description: () => $t({defaultMessage: "Hide or show link previews"}),
                keys: [["Shift", "L"]],
            },
            {description: () => $t({defaultMessage: "Copy link to message"}), keys: [["L"]]},
            {
                description: () => $t({defaultMessage: "View edit history"}),
                keys: [["Shift", "H"]],
            },
            {
                description: () => $t({defaultMessage: "Show message sender's user card"}),
                keys: [["U"]],
            },
        ],
    },
    {
        title: () => $t({defaultMessage: "Channel settings"}),
        shortcuts: [
            {
                description: () => $t({defaultMessage: "Scroll through channels"}),
                keys: [["↑"], ["↓"]],
            },
            {description: () => $t({defaultMessage: "Switch between tabs"}), keys: [["←"], ["→"]]},
            {
                description: () => $t({defaultMessage: "View channel messages"}),
                keys: [["Shift", "V"]],
            },
            {
                description: () =>
                    $t({defaultMessage: "Subscribe to/unsubscribe from selected channel"}),
                keys: [["Shift", "S"]],
            },
            {description: () => $t({defaultMessage: "Create new channel"}), keys: [["N"]]},
        ],
    },
];

// As Zulip's adjust_mac_kbd_tags, a Mac keyboard names Alt ⌥, and
// has ⌘ in place of Ctrl.
function key_label(key: string, is_mac: boolean): string {
    if (!is_mac) {
        return key;
    }
    return key === "Alt" ? "⌥" : key === "Ctrl" ? "⌘" : key;
}

function ShortcutKeys(props: {keys: string[][]; is_mac: boolean}): JSX.Element {
    return (
        <span class="keyboard-shortcuts-keys">
            <For each={props.keys}>
                {(combination, index) => (
                    <>
                        {index() > 0 && (
                            <span class="keyboard-shortcuts-or">{$t({defaultMessage: "or"})}</span>
                        )}
                        <span class="keyboard-shortcuts-combination">
                            <For each={combination}>
                                {(key) => (
                                    <kbd class="keyboard-shortcuts-key">
                                        {key_label(key, props.is_mac)}
                                    </kbd>
                                )}
                            </For>
                        </span>
                    </>
                )}
            </For>
        </span>
    );
}

export function KeyboardShortcutsDialog(props: {overlay: KeyboardShortcutsOverlay}): JSX.Element {
    const title_id = createUniqueId();
    const is_mac = has_mac_keyboard();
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
                <div class="keyboard-shortcuts-sections">
                    <For each={sections}>
                        {(section) => (
                            <table class="keyboard-shortcuts-table">
                                <caption class="keyboard-shortcuts-section-title">
                                    {section.title()}
                                </caption>
                                <tbody>
                                    <For each={section.shortcuts}>
                                        {(shortcut) => (
                                            <tr class="keyboard-shortcuts-row">
                                                <td class="keyboard-shortcuts-description">
                                                    {shortcut.description()}
                                                </td>
                                                <td class="keyboard-shortcuts-keys-cell">
                                                    <ShortcutKeys
                                                        keys={shortcut.keys}
                                                        is_mac={is_mac}
                                                    />
                                                </td>
                                            </tr>
                                        )}
                                    </For>
                                </tbody>
                            </table>
                        )}
                    </For>
                </div>
            </div>
        </dialog>
    );
}
