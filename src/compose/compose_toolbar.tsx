// The compose box's toolbar of formatting buttons, as zulip/zulip's
// compose_control_buttons.hbs (Apache-2.0).

import "../controls/icon_button.css";

import type {JSX} from "@solidjs/web";
import {For, Show, createSignal, untrack} from "solid-js";
import * as z from "zod/mini";

import {info_overlay} from "../help/info_overlay_state.ts";
import {$t} from "../i18n.ts";
import {AtSignIcon, FormattingHelpIcon, FormattingIcon, SmileIcon} from "../icons.tsx";
import {reading_order_key} from "../layout/page_direction.ts";
import {use_app} from "../state/app_context.ts";
import {load_saved, save} from "../storage/local_storage.ts";

import {ComposeAddMenu} from "./compose_add_menu.tsx";
import type {FormatType} from "./compose_format.ts";
import type {ComposeToolsOptions} from "./create_compose_tools.ts";
import {create_compose_tools} from "./create_compose_tools.ts";
import {UploadFilesButton} from "./create_uploads.tsx";
import {FormattingButton} from "./formatting_button.tsx";
import {ToolbarScroller} from "./toolbar_scroller.tsx";

const SHOWS_FORMATTING_STORAGE_KEY = "compose_shows_formatting";

// In groups separated by dividers.
const format_groups: FormatType[][] = [
    ["bold", "italic", "strikethrough"],
    ["link"],
    ["numbered", "bulleted", "quote", "spoiler", "code", "latex"],
];

function enabled_buttons(toolbar: HTMLElement): HTMLButtonElement[] {
    return [
        ...toolbar.querySelectorAll<HTMLButtonElement>(".compose-toolbar-button:not(:disabled)"),
    ];
}

// Arrow keys, Home and End move between the toolbar's enabled
// buttons. Tab does too, as in Zulip.
function on_toolbar_keydown(event: KeyboardEvent & {currentTarget: HTMLElement}): void {
    // Keys in the + menu come here too, through its portal.
    if (!(event.target instanceof Node) || !event.currentTarget.contains(event.target)) {
        return;
    }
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

// The buttons that Aa shows.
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
                            <span class="icon-button-strip">
                                <For each={group}>
                                    {(type) => (
                                        <FormattingButton
                                            type={type}
                                            is_mac={props.is_mac}
                                            disabled={props.disabled}
                                            on_format={props.on_format}
                                        />
                                    )}
                                </For>
                            </span>
                        )}
                    </For>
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

export function ComposeToolbar(props: {
    // Preview mode turns off the buttons that edit the text.
    preview_mode: boolean;
    is_mac: boolean;
    on_format: (type: FormatType) => void;
    on_emoji: (anchor: HTMLButtonElement) => void;
    on_mention: () => void;
    // What the + menu offers.
    add_options: Omit<ComposeToolsOptions, "choose_files">;
    upload_files: (files: File[]) => void;
    preview: JSX.Element;
}): JSX.Element {
    let file_input: HTMLInputElement | undefined;
    const add_tools = create_compose_tools({
        ...untrack(() => props.add_options),
        choose_files: () => file_input?.click(),
    });
    const [shows_formatting, set_shows_formatting] = createSignal(
        load_saved(SHOWS_FORMATTING_STORAGE_KEY, z.boolean()) ?? false,
    );
    function toggle_formatting(): void {
        const shows = !shows_formatting();
        set_shows_formatting(shows);
        save(SHOWS_FORMATTING_STORAGE_KEY, shows);
    }

    return (
        <div
            class="compose-toolbar-tools"
            role="toolbar"
            aria-label={$t({defaultMessage: "Message formatting"})}
            onKeyDown={on_toolbar_keydown}
        >
            <div class="compose-toolbar-main icon-button-strip">
                <ComposeAddMenu tools={add_tools} disabled={props.preview_mode} />
                <UploadFilesButton
                    disabled={props.preview_mode}
                    input_ref={(input) => {
                        file_input = input;
                    }}
                    on_files={(files) => {
                        props.upload_files(files);
                    }}
                />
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
                    onClick={toggle_formatting}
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
