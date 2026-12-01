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

// A key's label, or labels that differ on a Mac, where Zulip's
// data-mac-key overrides the usual one, such as for Ctrl+[, which is
// Ctrl there too.
type ShortcutKey = string | {label: string; mac_label: string};

// A shortcut's ways to press it, each a list of keys pressed
// together.
type Shortcut = {description: () => string; keys: ShortcutKey[][]};

type ShortcutSection = {title: () => string; shortcuts: Shortcut[]};

const ctrl_bracket: ShortcutKey[] = [{label: "Ctrl", mac_label: "Ctrl"}, "["];
const history_alt: ShortcutKey = {label: "Alt", mac_label: "⌘"};

const reply: Shortcut = {
    description: () => $t({defaultMessage: "Reply to message"}),
    keys: [["Enter"], ["R"]],
};
const new_channel_message: Shortcut = {
    description: () => $t({defaultMessage: "New channel message"}),
    keys: [["C"]],
};
const new_direct_message: Shortcut = {
    description: () => $t({defaultMessage: "New direct message"}),
    keys: [["X"]],
};
const cancel_compose: Shortcut = {
    description: () => $t({defaultMessage: "Cancel compose and save draft"}),
    keys: [["Esc"], ctrl_bracket],
};
const next_message: Shortcut = {
    description: () => $t({defaultMessage: "Next message"}),
    keys: [["↓"], ["J"]],
};
const last_message: Shortcut = {
    description: () => $t({defaultMessage: "Last message"}),
    keys: [["End"], ["Shift", "G"]],
};
const initiate_search: Shortcut = {
    description: () => $t({defaultMessage: "Initiate a search"}),
    keys: [["Ctrl", "K"], ["/"]],
};
const show_shortcuts: Shortcut = {
    description: () => $t({defaultMessage: "Show keyboard shortcuts"}),
    keys: [["?"]],
};

// As zulip/zulip's keyboard_shortcuts.hbs, with the shortcuts this
// client has, in its sections and order.
const sections: ShortcutSection[] = [
    {
        title: () => $t({defaultMessage: "The basics"}),
        shortcuts: [
            reply,
            new_channel_message,
            new_direct_message,
            cancel_compose,
            {description: () => $t({defaultMessage: "View drafts"}), keys: [["D"]]},
            next_message,
            last_message,
            {description: () => $t({defaultMessage: "Next unread topic"}), keys: [["N"]]},
            {
                description: () => $t({defaultMessage: "Next unread followed topic"}),
                keys: [["Shift", "N"]],
            },
            {
                description: () => $t({defaultMessage: "Next unread DM conversation"}),
                keys: [["P"]],
            },
            initiate_search,
            {description: () => $t({defaultMessage: "Set status"}), keys: [["Shift", "Y"]]},
            show_shortcuts,
            {
                description: () => $t({defaultMessage: "Go to your home view"}),
                keys: [ctrl_bracket, ["Esc"]],
            },
        ],
    },
    {
        title: () => $t({defaultMessage: "Search"}),
        shortcuts: [
            initiate_search,
            {description: () => $t({defaultMessage: "Filter left sidebar"}), keys: [["Q"]]},
            {description: () => $t({defaultMessage: "Filter users"}), keys: [["W"]]},
        ],
    },
    {
        title: () => $t({defaultMessage: "Scrolling"}),
        shortcuts: [
            {description: () => $t({defaultMessage: "Previous message"}), keys: [["↑"], ["K"]]},
            next_message,
            {
                description: () => $t({defaultMessage: "Scroll up"}),
                keys: [["PgUp"], ["Shift", "K"], ["Shift", "Space"]],
            },
            {
                description: () => $t({defaultMessage: "Scroll down"}),
                keys: [["PgDn"], ["Shift", "J"], ["Space"]],
            },
            last_message,
            {description: () => $t({defaultMessage: "First message"}), keys: [["Home"]]},
            {
                description: () => $t({defaultMessage: "Go back through viewing history"}),
                keys: [[history_alt, "←"]],
            },
            {
                description: () => $t({defaultMessage: "Go forward through viewing history"}),
                keys: [[history_alt, "→"]],
            },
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
            {
                description: () => $t({defaultMessage: "Zoom to message in conversation context"}),
                keys: [["Z"]],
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
            {
                description: () => $t({defaultMessage: "Cycle between channel views"}),
                keys: [
                    ["Shift", "A"],
                    ["Shift", "D"],
                ],
            },
            {description: () => $t({defaultMessage: "Go to inbox"}), keys: [["Shift", "I"]]},
            {description: () => $t({defaultMessage: "Go to recent conversations"}), keys: [["T"]]},
            {description: () => $t({defaultMessage: "Go to combined feed"}), keys: [["A"]]},
            {description: () => $t({defaultMessage: "Go to mentions"}), keys: [["Ctrl", "@"]]},
            {description: () => $t({defaultMessage: "Go to starred messages"}), keys: [["*"]]},
        ],
    },
    {
        title: () => $t({defaultMessage: "Composing messages"}),
        shortcuts: [
            new_channel_message,
            new_direct_message,
            reply,
            {description: () => $t({defaultMessage: "Quote message"}), keys: [[">"]]},
            {
                description: () => $t({defaultMessage: "Reply directly to sender"}),
                keys: [["Shift", "R"]],
            },
            {
                description: () => $t({defaultMessage: "Toggle preview mode"}),
                keys: [["Alt", "P"]],
            },
            cancel_compose,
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
            {description: () => $t({defaultMessage: "Move messages or topic"}), keys: [["M"]]},
            {
                description: () => $t({defaultMessage: "Star selected message"}),
                keys: [["Ctrl", "S"]],
            },
            {
                description: () => $t({defaultMessage: "Add emoji reaction to selected message"}),
                keys: [[":"]],
            },
            {
                description: () =>
                    $t({defaultMessage: "Toggle first emoji reaction on selected message"}),
                keys: [["="]],
            },
            {description: () => $t({defaultMessage: "React with 👍"}), keys: [["+"]]},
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
        title: () => $t({defaultMessage: "Menus"}),
        shortcuts: [
            {description: () => $t({defaultMessage: "Toggle the gear menu"}), keys: [["G"]]},
            {description: () => $t({defaultMessage: "Open message menu"}), keys: [["I"]]},
            show_shortcuts,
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
// has ⌘ in place of Ctrl, unless the key says otherwise.
function key_label(key: ShortcutKey, is_mac: boolean): string {
    if (typeof key !== "string") {
        return is_mac ? key.mac_label : key.label;
    }
    if (!is_mac) {
        return key;
    }
    return key === "Alt" ? "⌥" : key === "Ctrl" ? "⌘" : key;
}

function ShortcutKeys(props: {keys: ShortcutKey[][]; is_mac: boolean}): JSX.Element {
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
