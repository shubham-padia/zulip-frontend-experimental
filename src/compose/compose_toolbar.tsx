// The compose box's toolbar of formatting buttons, as zulip/zulip's
// compose_control_buttons.hbs (Apache-2.0).

import type {JSX} from "@solidjs/web";
import {For, Show, onSettled} from "solid-js";

import {info_overlay} from "../help/info_overlay_state.ts";
import {$t} from "../i18n.ts";
import {
    BoldIcon,
    BulletedListIcon,
    CodeIcon,
    FormattingHelpIcon,
    InsertLinkIcon,
    ItalicIcon,
    MathIcon,
    NumberedListIcon,
    PollIcon,
    QuoteIcon,
    SmileIcon,
    SpoilerIcon,
    StrikethroughIcon,
    TodoListIcon,
} from "../icons.tsx";
import {reading_order_key} from "../layout/page_direction.ts";
import {use_app} from "../state/app_context.ts";

import type {FormatType} from "./compose_format.ts";
import {ToolbarScroller} from "./toolbar_scroller.tsx";

type FormatButton = {
    type: FormatType;
    label: () => string;
    icon: (props: {class: string}) => JSX.Element;
    // The keyboard shortcut, in aria-keyshortcuts syntax with
    // Control, which is Meta on a Mac keyboard.
    shortcut?: string;
};

// In Zulip's order, in groups separated by dividers.
const format_groups: FormatButton[][] = [
    [
        {
            type: "link",
            label: () => $t({defaultMessage: "Link"}),
            icon: InsertLinkIcon,
            shortcut: "Control+Shift+L",
        },
        {
            type: "bold",
            label: () => $t({defaultMessage: "Bold"}),
            icon: BoldIcon,
            shortcut: "Control+B",
        },
        {
            type: "italic",
            label: () => $t({defaultMessage: "Italic"}),
            icon: ItalicIcon,
            shortcut: "Control+I",
        },
        {
            type: "strikethrough",
            label: () => $t({defaultMessage: "Strikethrough"}),
            icon: StrikethroughIcon,
        },
    ],
    [
        {
            type: "numbered",
            label: () => $t({defaultMessage: "Numbered list"}),
            icon: NumberedListIcon,
        },
        {
            type: "bulleted",
            label: () => $t({defaultMessage: "Bulleted list"}),
            icon: BulletedListIcon,
        },
    ],
    [
        {type: "quote", label: () => $t({defaultMessage: "Quote"}), icon: QuoteIcon},
        {type: "spoiler", label: () => $t({defaultMessage: "Spoiler"}), icon: SpoilerIcon},
        {
            type: "code",
            label: () => $t({defaultMessage: "Code"}),
            icon: CodeIcon,
            shortcut: "Control+Shift+C",
        },
        {type: "latex", label: () => $t({defaultMessage: "Math (LaTeX)"}), icon: MathIcon},
    ],
];

const widget_buttons: {
    kind: "poll" | "todo";
    label: () => string;
    // The second line of the button's tooltip, which says why it is
    // disabled once the message has text.
    note: () => string;
    icon: (props: {class: string}) => JSX.Element;
}[] = [
    {
        kind: "poll",
        label: () => $t({defaultMessage: "Add poll"}),
        note: () => $t({defaultMessage: "A poll must be an entire message."}),
        icon: PollIcon,
    },
    {
        kind: "todo",
        label: () => $t({defaultMessage: "Add to-do list"}),
        note: () => $t({defaultMessage: "A to-do list must be an entire message."}),
        icon: TodoListIcon,
    },
];

function keyboard_shortcut(shortcut: string, is_mac: boolean): string {
    return is_mac ? shortcut.replace("Control", "Meta") : shortcut;
}

// As the web app's tooltip_hotkey_hints, the keys of an
// aria-keyshortcuts value, as "Ctrl Shift L".
function tooltip_hotkey(shortcut: string): string {
    return shortcut.replace("Control", "Ctrl").replaceAll("+", " ");
}

function enabled_buttons(toolbar: HTMLElement): HTMLButtonElement[] {
    return [...toolbar.querySelectorAll<HTMLButtonElement>("button:not(:disabled)")];
}

// As in the ARIA toolbar pattern, one button of the toolbar is in
// the tab order: the one focused last.
function set_tab_stop(toolbar: HTMLElement, tab_stop: HTMLButtonElement | undefined): void {
    for (const button of toolbar.querySelectorAll("button")) {
        button.tabIndex = button === tab_stop ? 0 : -1;
    }
}

// Arrow keys, Home and End move between the toolbar's enabled
// buttons; Tab leaves the toolbar.
function on_toolbar_keydown(event: KeyboardEvent & {currentTarget: HTMLElement}): void {
    const buttons = enabled_buttons(event.currentTarget);
    const current = buttons.findIndex((button) => button === document.activeElement);
    let next: number;
    switch (reading_order_key(event.key)) {
        case "ArrowRight":
            next = (current + 1) % buttons.length;
            break;
        case "ArrowLeft":
            next = (current - 1 + buttons.length) % buttons.length;
            break;
        case "Home":
            next = 0;
            break;
        case "End":
            next = buttons.length - 1;
            break;
        default:
            return;
    }
    event.preventDefault();
    buttons[next]?.focus();
}

export function ComposeToolbar(props: {
    // Preview mode turns off the buttons that edit the text.
    preview_mode: boolean;
    is_mac: boolean;
    on_format: (type: FormatType) => void;
    on_emoji: (anchor: HTMLButtonElement) => void;
    // Buttons after the emoji button, such as Add global time.
    tools?: JSX.Element;
    // The poll and to-do list buttons, which the edit form has none
    // of, as in Zulip. They must be whole messages, so their buttons
    // work only in an empty box.
    widgets?: {has_content: boolean; on_widget: (kind: "poll" | "todo") => void};
    // Buttons before the formatting buttons, such as Preview.
    children?: JSX.Element;
}): JSX.Element {
    const {state} = use_app();
    let toolbar: HTMLDivElement | undefined;
    onSettled(() => {
        if (toolbar !== undefined) {
            set_tab_stop(toolbar, enabled_buttons(toolbar)[0]);
        }
    });
    return (
        <ToolbarScroller>
            {(scroller) => (
                <div
                    ref={(element) => {
                        toolbar = element;
                        scroller.ref(element);
                    }}
                    class="compose-toolbar-buttons"
                    role="toolbar"
                    aria-label={$t({defaultMessage: "Message formatting"})}
                    onScroll={scroller.on_scroll}
                    onKeyDown={on_toolbar_keydown}
                    onFocusIn={(event) => {
                        if (event.target instanceof HTMLButtonElement) {
                            set_tab_stop(event.currentTarget, event.target);
                        }
                    }}
                >
                    {props.children}
                    <button
                        type="button"
                        class="compose-toolbar-button compose-emoji-button"
                        aria-label={$t({defaultMessage: "Add emoji"})}
                        data-tooltip={$t({defaultMessage: "Add emoji"})}
                        disabled={props.preview_mode}
                        onClick={(event) => {
                            props.on_emoji(event.currentTarget);
                        }}
                    >
                        <SmileIcon class="compose-toolbar-icon" />
                    </button>
                    {props.tools}
                    <For each={format_groups}>
                        {(group) => (
                            <>
                                <span class="compose-toolbar-divider" aria-hidden="true" />
                                <For each={group}>
                                    {(button) => (
                                        <button
                                            type="button"
                                            class="compose-toolbar-button"
                                            data-format-type={button.type}
                                            aria-label={button.label()}
                                            data-tooltip={button.label()}
                                            data-tooltip-hotkey={
                                                button.shortcut === undefined
                                                    ? undefined
                                                    : tooltip_hotkey(button.shortcut)
                                            }
                                            aria-keyshortcuts={
                                                button.shortcut === undefined
                                                    ? undefined
                                                    : keyboard_shortcut(
                                                          button.shortcut,
                                                          props.is_mac,
                                                      )
                                            }
                                            disabled={props.preview_mode}
                                            // Keep the textarea's selection,
                                            // which the format applies to.
                                            onMouseDown={(event) => {
                                                event.preventDefault();
                                            }}
                                            onClick={() => {
                                                props.on_format(button.type);
                                            }}
                                        >
                                            {button.icon({class: "compose-toolbar-icon"})}
                                        </button>
                                    )}
                                </For>
                            </>
                        )}
                    </For>
                    <Show when={props.widgets}>
                        {(widgets) => (
                            <>
                                <span class="compose-toolbar-divider" aria-hidden="true" />
                                <For each={widget_buttons}>
                                    {(button) => (
                                        <button
                                            type="button"
                                            class={`compose-toolbar-button compose-add-${button.kind}-button`}
                                            aria-label={button.label()}
                                            data-tooltip={button.label()}
                                            data-tooltip-note={button.note()}
                                            aria-haspopup="dialog"
                                            aria-disabled={
                                                widgets().has_content ? "true" : undefined
                                            }
                                            disabled={props.preview_mode}
                                            onClick={() => {
                                                if (!widgets().has_content) {
                                                    widgets().on_widget(button.kind);
                                                }
                                            }}
                                        >
                                            {button.icon({class: "compose-toolbar-icon"})}
                                        </button>
                                    )}
                                </For>
                            </>
                        )}
                    </Show>
                    <button
                        type="button"
                        class="compose-toolbar-button compose-help-button"
                        aria-label={$t({defaultMessage: "Message formatting"})}
                        data-tooltip={$t({defaultMessage: "Message formatting"})}
                        aria-haspopup="dialog"
                        onClick={() => {
                            info_overlay(state).open("message-formatting");
                        }}
                    >
                        <FormattingHelpIcon class="compose-toolbar-icon" />
                    </button>
                </div>
            )}
        </ToolbarScroller>
    );
}
