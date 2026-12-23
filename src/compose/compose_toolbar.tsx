// The compose box's toolbar of formatting buttons, as zulip/zulip's
// compose_control_buttons.hbs (Apache-2.0).

import type {JSX} from "@solidjs/web";
import {For, Show, createEffect, createSignal, untrack} from "solid-js";
import * as z from "zod/mini";

import {info_overlay} from "../help/info_overlay_state.ts";
import {$t} from "../i18n.ts";
import {
    AtSignIcon,
    BoldIcon,
    BulletedListIcon,
    CodeIcon,
    FormattingHelpIcon,
    FormattingIcon,
    ItalicIcon,
    LinkLineIcon,
    MathIcon,
    NumberedListIcon,
    QuoteIcon,
    SmileIcon,
    SpoilerIcon,
    StrikethroughIcon,
} from "../icons.tsx";
import {reading_order_key} from "../layout/page_direction.ts";
import {use_app} from "../state/app_context.ts";
import {load_saved, save} from "../storage/local_storage.ts";

import {ComposeAddMenu} from "./compose_add_menu.tsx";
import type {FormatType} from "./compose_format.ts";
import type {ComposeToolsOptions} from "./create_compose_tools.ts";
import {create_compose_tools} from "./create_compose_tools.ts";
import {ToolbarScroller} from "./toolbar_scroller.tsx";

const SHOWS_FORMATTING_STORAGE_KEY = "compose_shows_formatting";

type FormatButton = {
    type: FormatType;
    label: () => string;
    icon: (props: {class: string}) => JSX.Element;
    // The keyboard shortcut, in aria-keyshortcuts syntax with
    // Control, which is Meta on a Mac keyboard.
    shortcut?: string;
};

// In groups separated by dividers.
const format_groups: FormatButton[][] = [
    [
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
            type: "link",
            label: () => $t({defaultMessage: "Link"}),
            icon: LinkLineIcon,
            shortcut: "Control+Shift+L",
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

function keyboard_shortcut(shortcut: string, is_mac: boolean): string {
    return is_mac ? shortcut.replace("Control", "Meta") : shortcut;
}

// As the web app's tooltip_hotkey_hints, the keys of an
// aria-keyshortcuts value, as "Ctrl Shift L".
function tooltip_hotkey(shortcut: string): string {
    return shortcut.replace("Control", "Ctrl").replaceAll("+", " ");
}

function enabled_buttons(toolbar: HTMLElement): HTMLButtonElement[] {
    return [
        ...toolbar.querySelectorAll<HTMLButtonElement>(".compose-toolbar-button:not(:disabled)"),
    ];
}

// As in the ARIA toolbar pattern, one button of the toolbar is in
// the tab order: the one focused last.
function set_tab_stop(toolbar: HTMLElement, tab_stop: Element | undefined): void {
    for (const button of toolbar.querySelectorAll<HTMLButtonElement>(".compose-toolbar-button")) {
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

// The buttons that Aa shows. The toolbar moves the tab stop to one that
// gets the focus.
function FormattingButtons(props: {
    disabled: boolean;
    is_mac: boolean;
    on_format: (type: FormatType) => void;
}): JSX.Element {
    const {state} = use_app();
    return (
        <ToolbarScroller>
            {(scroller) => (
                <div
                    ref={scroller.ref}
                    class="compose-toolbar-buttons"
                    onScroll={scroller.on_scroll}
                >
                    <For each={format_groups}>
                        {(group) => (
                            <>
                                <span class="compose-toolbar-divider" aria-hidden="true" />
                                <For each={group}>
                                    {(button) => (
                                        <button
                                            type="button"
                                            tabindex="-1"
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
                                            disabled={props.disabled}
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
                    <button
                        type="button"
                        tabindex="-1"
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

export function ComposeToolbar(props: {
    // Preview mode turns off the buttons that edit the text.
    preview_mode: boolean;
    is_mac: boolean;
    on_format: (type: FormatType) => void;
    on_emoji: (anchor: HTMLButtonElement) => void;
    on_mention: () => void;
    // What the + menu offers.
    add_options: ComposeToolsOptions;
    upload: JSX.Element;
    preview: JSX.Element;
}): JSX.Element {
    const add_tools = create_compose_tools(untrack(() => props.add_options));
    const [shows_formatting, set_shows_formatting] = createSignal(
        load_saved(SHOWS_FORMATTING_STORAGE_KEY, z.boolean()) ?? false,
    );
    let toolbar: HTMLDivElement | undefined;

    function move_tab_stop(button: Element | undefined): void {
        if (toolbar !== undefined) {
            set_tab_stop(toolbar, button);
        }
    }

    function toggle_formatting(button: HTMLButtonElement): void {
        const shows = !shows_formatting();
        set_shows_formatting(shows);
        save(SHOWS_FORMATTING_STORAGE_KEY, shows);
        // The button with the tab stop may go.
        move_tab_stop(button);
    }

    // Preview mode turns off most buttons, the tab stop maybe among
    // them.
    createEffect(
        () => props.preview_mode,
        () => {
            if (toolbar?.querySelector('[tabindex="0"]:not(:disabled)') === null) {
                move_tab_stop(enabled_buttons(toolbar)[0]);
            }
        },
    );

    return (
        <div
            ref={(element) => {
                toolbar = element;
            }}
            class="compose-toolbar-tools"
            role="toolbar"
            aria-label={$t({defaultMessage: "Message formatting"})}
            onKeyDown={on_toolbar_keydown}
            onFocusIn={(event) => {
                if (event.target.classList.contains("compose-toolbar-button")) {
                    move_tab_stop(event.target);
                }
            }}
        >
            <div class="compose-toolbar-main">
                <ComposeAddMenu tools={add_tools} disabled={props.preview_mode} />
                {props.upload}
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
                <button
                    type="button"
                    class="compose-toolbar-button compose-mention-button"
                    aria-label={$t({defaultMessage: "Mention someone"})}
                    data-tooltip={$t({defaultMessage: "Mention someone"})}
                    disabled={props.preview_mode}
                    // Suggestions close when the message loses the
                    // focus.
                    onMouseDown={(event) => {
                        event.preventDefault();
                    }}
                    onClick={() => {
                        props.on_mention();
                    }}
                >
                    <AtSignIcon class="compose-toolbar-icon" />
                </button>
                {props.preview}
                <button
                    type="button"
                    class="compose-toolbar-button compose-formatting-toggle"
                    aria-label={$t({defaultMessage: "Formatting"})}
                    data-tooltip={$t({defaultMessage: "Formatting"})}
                    aria-expanded={shows_formatting() ? "true" : "false"}
                    // The message keeps the focus and its selection.
                    onMouseDown={(event) => {
                        event.preventDefault();
                    }}
                    onClick={(event) => {
                        toggle_formatting(event.currentTarget);
                    }}
                >
                    <FormattingIcon class="compose-toolbar-icon" />
                </button>
            </div>
            <Show when={shows_formatting()}>
                <FormattingButtons
                    disabled={props.preview_mode}
                    is_mac={props.is_mac}
                    on_format={(type) => {
                        props.on_format(type);
                    }}
                />
            </Show>
        </div>
    );
}
