// The keyboard shortcuts list in the info overlay, as zulip/zulip's
// keyboard_shortcuts.hbs (Apache-2.0). It lists the shortcuts this
// client has, and links to the help center's page on them.

import "./keyboard_shortcuts.css";

import type {JSX} from "@solidjs/web";
import {For} from "solid-js";

import {has_mac_keyboard} from "../compose/compose_textarea.ts";
import type {HelpSection} from "../help/help_sections.tsx";
import {HelpSections} from "../help/help_sections.tsx";
import {$t} from "../i18n.ts";
import {use_server_page_url} from "../routing/server_page_url.ts";

// A key's label, or labels that differ on a Mac, where Zulip's
// data-mac-key overrides the usual one, such as for Ctrl+[, which is
// Ctrl there too. A key without a label is only pressed on a Mac.
type ShortcutKey = string | {label?: string; mac_label: string};

// A shortcut's ways to press it, each a list of keys pressed
// together.
export type Shortcut = {description: () => string; keys: ShortcutKey[][]};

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
const sections: {title: () => string; shortcuts: Shortcut[]}[] = [
    {
        title: () => $t({defaultMessage: "The basics"}),
        shortcuts: [
            reply,
            new_channel_message,
            new_direct_message,
            {
                description: () => $t({defaultMessage: "Paste formatted text"}),
                keys: [["Ctrl", "V"]],
            },
            {
                description: () => $t({defaultMessage: "Paste as plain text"}),
                keys: [["Ctrl", {mac_label: "⌥"}, "Shift", "V"]],
            },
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
                description: () =>
                    $t({defaultMessage: "Go to list of topics for the current channel"}),
                keys: [["Y"]],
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
            {
                description: () =>
                    $t({defaultMessage: "Go to the conversation you are composing to"}),
                keys: [["Ctrl", "."]],
            },
        ],
    },
    {
        title: () => $t({defaultMessage: "Composing messages"}),
        shortcuts: [
            new_channel_message,
            new_direct_message,
            reply,
            {description: () => $t({defaultMessage: "Quote message or selection"}), keys: [[">"]]},
            {
                description: () => $t({defaultMessage: "Forward message or selection"}),
                keys: [["<"]],
            },
            {
                description: () => $t({defaultMessage: "Reply directly to sender"}),
                keys: [["Shift", "R"]],
            },
            {description: () => $t({defaultMessage: "Reply @-mentioning sender"}), keys: [["@"]]},
            {
                description: () => $t({defaultMessage: "Send message"}),
                keys: [
                    ["Tab", "Enter"],
                    ["Ctrl", "Enter"],
                ],
            },
            {
                description: () => $t({defaultMessage: "Insert new line"}),
                keys: [["Shift", "Enter"]],
            },
            {
                description: () => $t({defaultMessage: "Use or create a saved snippet"}),
                keys: [["Ctrl", "'"]],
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
            {description: () => $t({defaultMessage: "Edit your last message"}), keys: [["←"]]},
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
            {
                description: () => `${$t({defaultMessage: "React to selected message with"})} 👍`,
                keys: [["+"]],
            },
            {
                description: () => $t({defaultMessage: "Mark as unread from selected message"}),
                keys: [["Shift", "U"]],
            },
            {
                description: () => $t({defaultMessage: "Collapse/show selected message"}),
                keys: [["-"]],
            },
            {description: () => $t({defaultMessage: "Toggle topic mute"}), keys: [["Shift", "M"]]},
            {
                description: () =>
                    $t({defaultMessage: "Hide/show link previews on selected message"}),
                keys: [["Shift", "L"]],
            },
            {description: () => $t({defaultMessage: "Copy link to message"}), keys: [["L"]]},
            {
                description: () => $t({defaultMessage: "View edit and move history"}),
                keys: [["Shift", "H"]],
            },
            {
                description: () => $t({defaultMessage: "Show message sender's user card"}),
                keys: [["U"]],
            },
            {description: () => $t({defaultMessage: "Show images in thread"}), keys: [["V"]]},
        ],
    },
    {
        title: () => $t({defaultMessage: "Recent conversations"}),
        shortcuts: [
            {description: () => $t({defaultMessage: "View recent conversations"}), keys: [["T"]]},
            {description: () => $t({defaultMessage: "Filter topics"}), keys: [["T"]]},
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
            // G opens the gear menu, and the arrow keys go from it
            // to the menus beside it.
            {description: () => $t({defaultMessage: "Open personal menu"}), keys: [["G", "→"]]},
            {description: () => $t({defaultMessage: "Open help menu"}), keys: [["G", "←"]]},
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
function key_label(key: ShortcutKey, is_mac: boolean): string | undefined {
    if (typeof key !== "string") {
        return is_mac ? key.mac_label : key.label;
    }
    if (!is_mac) {
        return key;
    }
    return key === "Alt" ? "⌥" : key === "Ctrl" ? "⌘" : key;
}

export function ShortcutKeys(props: {keys: ShortcutKey[][]; is_mac: boolean}): JSX.Element {
    return (
        <span class="keyboard-shortcuts-keys">
            <For each={props.keys}>
                {(combination, index) => (
                    <>
                        {index() > 0 && (
                            <span class="keyboard-shortcuts-or">{$t({defaultMessage: "or"})}</span>
                        )}
                        <span class="keyboard-shortcuts-combination">
                            <For
                                each={combination
                                    .map((key) => key_label(key, props.is_mac))
                                    .filter((label) => label !== undefined)}
                            >
                                {(label) => <kbd class="keyboard-shortcuts-key">{label}</kbd>}
                            </For>
                        </span>
                    </>
                )}
            </For>
        </span>
    );
}

// What people also call a key, to find it by. In English, as the names
// on the keys are.
const other_key_names: Record<string, string> = {
    Ctrl: "Control",
    Esc: "Escape",
    PgUp: "Page up",
    PgDn: "Page down",
    "⌘": "Cmd Command",
    "⌥": "Option Alt",
    "↑": "Up arrow",
    "↓": "Down arrow",
    "←": "Left arrow",
    "→": "Right arrow",
};

// The keys as text, to find them by.
export function keys_text(keys: readonly ShortcutKey[]): string {
    const is_mac = has_mac_keyboard();
    return keys
        .map((key) => key_label(key, is_mac))
        .filter((label) => label !== undefined)
        .map((label) => `${label} ${other_key_names[label] ?? ""}`)
        .join(" ");
}

export function shortcut_sections(): HelpSection<Shortcut>[] {
    return sections.map((section) => ({title: section.title(), rows: section.shortcuts}));
}

export function shortcut_text(shortcut: Shortcut): string {
    return `${shortcut.description()} ${keys_text(shortcut.keys.flat())}`;
}

export function KeyboardShortcutsList(props: {
    sections: readonly HelpSection<Shortcut>[];
}): JSX.Element {
    const is_mac = has_mac_keyboard();
    const server_page_url = use_server_page_url();
    return (
        <>
            <HelpSections
                class="keyboard-shortcuts-sections"
                sections={props.sections}
                render_row={(shortcut) => (
                    <>
                        <td class="keyboard-shortcuts-description">{shortcut.description()}</td>
                        <td class="keyboard-shortcuts-keys-cell">
                            <ShortcutKeys keys={shortcut.keys} is_mac={is_mac} />
                        </td>
                    </>
                )}
            />
            <a
                class="info-overlay-docs-link"
                href={server_page_url("/help/keyboard-shortcuts")}
                target="_blank"
                rel="noopener noreferrer"
            >
                {$t({defaultMessage: "Detailed keyboard shortcuts documentation"})}
            </a>
        </>
    );
}
