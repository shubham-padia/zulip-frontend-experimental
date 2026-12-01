// The compose box's toolbar of formatting buttons, as zulip/zulip's
// compose_control_buttons.hbs (Apache-2.0).

import type {JSX} from "@solidjs/web";
import {For, Show, onSettled} from "solid-js";

import {$t} from "../i18n.ts";
import {
    BoldIcon,
    BulletedListIcon,
    CodeIcon,
    ItalicIcon,
    LinkIcon,
    MathIcon,
    NumberedListIcon,
    PollIcon,
    QuoteIcon,
    SmileIcon,
    SpoilerIcon,
    StrikethroughIcon,
    TodoListIcon,
    VideoCallIcon,
    VoiceCallIcon,
} from "../icons.tsx";

import type {FormatType} from "./compose_format.ts";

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
            icon: LinkIcon,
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
    disabled_title: () => string;
    icon: (props: {class: string}) => JSX.Element;
}[] = [
    {
        kind: "poll",
        label: () => $t({defaultMessage: "Add poll"}),
        disabled_title: () => $t({defaultMessage: "A poll must be an entire message."}),
        icon: PollIcon,
    },
    {
        kind: "todo",
        label: () => $t({defaultMessage: "Add to-do list"}),
        disabled_title: () => $t({defaultMessage: "A to-do list must be an entire message."}),
        icon: TodoListIcon,
    },
];

function keyboard_shortcut(shortcut: string, is_mac: boolean): string {
    return is_mac ? shortcut.replace("Control", "Meta") : shortcut;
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
    switch (event.key) {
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
    // Whether the organization's call provider lets the box add call
    // links, and adds one.
    can_add_call_link: boolean;
    on_call: (is_audio_call: boolean) => void;
    // Polls and to-do lists must be whole messages, so their buttons
    // work only in an empty box.
    has_content: boolean;
    on_widget: (kind: "poll" | "todo") => void;
    // Buttons before the formatting buttons, such as Preview.
    children?: JSX.Element;
}): JSX.Element {
    let toolbar: HTMLDivElement | undefined;
    onSettled(() => {
        if (toolbar !== undefined) {
            set_tab_stop(toolbar, enabled_buttons(toolbar)[0]);
        }
    });
    return (
        <div
            ref={(element) => {
                toolbar = element;
            }}
            class="compose-toolbar-buttons"
            role="toolbar"
            aria-label={$t({defaultMessage: "Formatting"})}
            onKeyDown={on_toolbar_keydown}
            onFocusIn={(event) => {
                if (event.target instanceof HTMLButtonElement) {
                    set_tab_stop(event.currentTarget, event.target);
                }
            }}
        >
            {props.children}
            <Show when={props.can_add_call_link}>
                <button
                    type="button"
                    class="compose-toolbar-button compose-video-call-button"
                    aria-label={$t({defaultMessage: "Add video call"})}
                    title={$t({defaultMessage: "Add video call"})}
                    disabled={props.preview_mode}
                    onClick={() => {
                        props.on_call(false);
                    }}
                >
                    <VideoCallIcon class="compose-toolbar-icon" />
                </button>
                <button
                    type="button"
                    class="compose-toolbar-button compose-voice-call-button"
                    aria-label={$t({defaultMessage: "Add voice call"})}
                    title={$t({defaultMessage: "Add voice call"})}
                    disabled={props.preview_mode}
                    onClick={() => {
                        props.on_call(true);
                    }}
                >
                    <VoiceCallIcon class="compose-toolbar-icon" />
                </button>
            </Show>
            <span class="compose-toolbar-divider" aria-hidden="true" />
            <button
                type="button"
                class="compose-toolbar-button compose-emoji-button"
                aria-label={$t({defaultMessage: "Add emoji"})}
                title={$t({defaultMessage: "Add emoji"})}
                disabled={props.preview_mode}
                onClick={(event) => {
                    props.on_emoji(event.currentTarget);
                }}
            >
                <SmileIcon class="compose-toolbar-icon" />
            </button>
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
                                    title={button.label()}
                                    aria-keyshortcuts={
                                        button.shortcut === undefined
                                            ? undefined
                                            : keyboard_shortcut(button.shortcut, props.is_mac)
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
            <span class="compose-toolbar-divider" aria-hidden="true" />
            <For each={widget_buttons}>
                {(button) => (
                    <button
                        type="button"
                        class={`compose-toolbar-button compose-add-${button.kind}-button`}
                        aria-label={button.label()}
                        title={props.has_content ? button.disabled_title() : button.label()}
                        aria-haspopup="dialog"
                        aria-disabled={props.has_content ? "true" : undefined}
                        disabled={props.preview_mode}
                        onClick={() => {
                            if (!props.has_content) {
                                props.on_widget(button.kind);
                            }
                        }}
                    >
                        {button.icon({class: "compose-toolbar-icon"})}
                    </button>
                )}
            </For>
        </div>
    );
}
