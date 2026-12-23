// The message actions on a phone, in reach of a thumb: the message
// they are about, reactions, the most used actions as large buttons,
// and the rest of the menu's items as cards.

import "../popovers/popover.css";
import "./message_sheet.css";

import type {JSX} from "@solidjs/web";
import {For, Show, createMemo, untrack} from "solid-js";

import {emoji_reaction_details} from "../emoji/emoji_data.ts";
import {get_frequently_used_emojis} from "../emoji/emoji_frequency.ts";
import {EmojiGlyph} from "../emoji/emoji_glyph.tsx";
import {get_quick_emojis} from "../emoji/emoji_picker_catalog.ts";
import {display_name} from "../emoji/emoji_picker_labels.ts";
import {use_emoji_data} from "../emoji/use_emoji_data.ts";
import {$t} from "../i18n.ts";
import {SmilePlusIcon, StarIcon} from "../icons.tsx";
import {reading_order_key} from "../layout/page_direction.ts";
import {MutedSenderAvatar} from "../message_feed/muted_messages.tsx";
import {is_user_muted} from "../muted_users.ts";
import {move_menu_focus} from "../popovers/menu_keys.ts";
import {PopoverMenuItem, popover_menu_items} from "../popovers/popover.tsx";
import {message_text} from "../rendered_markdown/message_text.ts";
import {use_app} from "../state/app_context.ts";
import {is_in_archived_channel} from "../state/message_permissions.ts";
import type {Message} from "../state/types.ts";
import {UserPicture} from "../user_picture/user_picture.tsx";

import type {MessageActions} from "./message_actions.ts";
import {first_control} from "./message_controls.tsx";
import type {MenuItem} from "./message_menu_items.tsx";
import {create_has_reacted} from "./reaction_picker.tsx";

const QUICK_REACTION_COUNT = 6;

// The menu's items that are large buttons, and those of the last card,
// in order. Every other item goes to the first card, so that none is
// lost.
const BUTTON_KEYS = ["quote", "forward", "star", "copy_link"];
const LAST_CARD_KEYS = ["read_receipts", "source", "edit_history", "delete", "report"];

function pick_items(items: readonly MenuItem[], keys: readonly string[]): MenuItem[] {
    return keys.flatMap((key) => items.filter((item) => item.key === key));
}

// What a large button has room for. Screen readers get the whole
// label.
function short_label(item: MenuItem, is_starred: boolean): string {
    switch (item.key) {
        case "quote":
            return $t({defaultMessage: "Quote"});
        case "forward":
            return $t({defaultMessage: "Forward"});
        case "star":
            return is_starred ? $t({defaultMessage: "Unstar"}) : $t({defaultMessage: "Star"});
        case "copy_link":
            return $t({defaultMessage: "Copy link"});
    }
    return item.label;
}

// Left and Right move in a row, like Up and Down in the whole menu.
function on_row_keydown(event: KeyboardEvent & {currentTarget: HTMLElement}): void {
    const key = {ArrowLeft: "ArrowUp", ArrowRight: "ArrowDown"}[reading_order_key(event.key)];
    if (key !== undefined && move_menu_focus(popover_menu_items(event.currentTarget), key)) {
        event.preventDefault();
    }
}

// A muted sender's message shows neither name nor text, as in the
// feed.
function QuotedMessage(props: {message: Message}): JSX.Element {
    const {state} = use_app();
    return (
        // Screen readers have just read the message, and a menu holds
        // only items.
        <div class="message-actions-sheet-quote" aria-hidden="true">
            <Show
                when={!is_user_muted(state, props.message.sender_id)}
                fallback={
                    <>
                        <MutedSenderAvatar class="message-actions-sheet-quote-picture" />
                        <div class="message-actions-sheet-quote-text">
                            {$t({defaultMessage: "Message from a muted user."})}
                        </div>
                    </>
                }
            >
                <UserPicture
                    class="message-actions-sheet-quote-picture"
                    user_id={props.message.sender_id}
                    url={props.message.avatar_url ?? undefined}
                />
                <div class="message-actions-sheet-quote-lines">
                    <div dir="auto" class="message-actions-sheet-quote-name">
                        {state.users[props.message.sender_id]?.full_name ??
                            props.message.sender_full_name}
                    </div>
                    <div dir="auto" class="message-actions-sheet-quote-text">
                        {message_text(props.message)}
                    </div>
                </div>
            </Show>
        </div>
    );
}

function QuickReactions(props: {message: Message; message_actions: MessageActions}): JSX.Element {
    const {state} = use_app();
    const emoji_data = use_emoji_data(state);
    // Those of the moment it opens, so that they don't move under the
    // finger.
    const frequently_used = untrack(() => get_frequently_used_emojis(state));
    const emojis = createMemo(() => {
        const data = emoji_data();
        return data === undefined
            ? []
            : get_quick_emojis(data, frequently_used, QUICK_REACTION_COUNT);
    });
    const has_reacted = create_has_reacted(() => props.message.id);
    return (
        <div
            class="message-actions-sheet-reactions"
            role="group"
            aria-label={$t({defaultMessage: "Add emoji reaction"})}
            onKeyDown={on_row_keydown}
        >
            <For each={emojis()}>
                {(suggestion) => (
                    <button
                        type="button"
                        class="popover-menu-item message-actions-sheet-reaction"
                        role="menuitemcheckbox"
                        aria-checked={has_reacted(suggestion.emoji) ? "true" : "false"}
                        aria-label={display_name(suggestion)}
                        onClick={() => {
                            const {message, message_actions} = props;
                            message_actions.close_menu();
                            message_actions.toggle_reaction(
                                message.id,
                                emoji_reaction_details(suggestion.emoji),
                            );
                        }}
                    >
                        <EmojiGlyph emoji={suggestion.emoji} />
                    </button>
                )}
            </For>
            <button
                type="button"
                class="popover-menu-item message-actions-sheet-reaction message-menu-react"
                role="menuitem"
                aria-label={$t({defaultMessage: "Add emoji reaction"})}
                onClick={() => {
                    props.message_actions.toggle_reaction_picker(props.message.id);
                }}
            >
                <SmilePlusIcon class="popover-menu-item-icon" />
            </button>
        </div>
    );
}

export function MessageSheet(props: {
    message: Message;
    // The menu's items on a computer.
    groups: MenuItem[][];
    message_actions: MessageActions;
}): JSX.Element {
    const {state} = use_app();
    // As the bar of a message's controls and the menu offer together.
    const can_react = (): boolean =>
        !state.is_spectator &&
        !is_in_archived_channel(state, props.message) &&
        (!props.message.is_me_message || first_control(props.message, state) === "react");
    const items = createMemo((): MenuItem[] => {
        const {message, message_actions} = props;
        return [
            ...props.groups.flat().filter((item) => item.key !== "react"),
            {
                key: "star",
                label: message.is_starred
                    ? $t({defaultMessage: "Unstar message"})
                    : $t({defaultMessage: "Star message"}),
                hotkey: undefined,
                icon: StarIcon,
                run() {
                    message_actions.close_menu();
                    message_actions.toggle_starred(message.id);
                },
            },
        ];
    });
    const cards = createMemo(() =>
        [
            items().filter(
                (item) => !BUTTON_KEYS.includes(item.key) && !LAST_CARD_KEYS.includes(item.key),
            ),
            pick_items(items(), LAST_CARD_KEYS),
        ].filter((card) => card.length > 0),
    );
    return (
        <div class="message-actions-sheet">
            <QuotedMessage message={props.message} />
            <Show when={can_react()}>
                <QuickReactions message={props.message} message_actions={props.message_actions} />
            </Show>
            <div class="message-actions-sheet-buttons" role="group" onKeyDown={on_row_keydown}>
                <For each={pick_items(items(), BUTTON_KEYS)} keyed={(item) => item.key}>
                    {(item) => (
                        <button
                            type="button"
                            class={[
                                "popover-menu-item message-actions-sheet-button",
                                `message-menu-${item().key}`,
                                {
                                    "message-actions-sheet-button-starred":
                                        item().key === "star" && props.message.is_starred,
                                },
                            ]}
                            role="menuitem"
                            aria-label={item().label}
                            onClick={() => {
                                item().run();
                            }}
                        >
                            {item().icon({class: "popover-menu-item-icon"})}
                            <span dir="auto" class="message-actions-sheet-button-label">
                                {short_label(item(), props.message.is_starred)}
                            </span>
                        </button>
                    )}
                </For>
            </div>
            {/* Kept by position, as in the menu. */}
            <For each={cards()} keyed={false}>
                {(card) => (
                    <div class="message-actions-sheet-card" role="group">
                        <For each={card()} keyed={(item) => item.key}>
                            {(item) => (
                                <PopoverMenuItem
                                    class={`message-menu-${item().key}`}
                                    icon={item().icon}
                                    label={item().label}
                                    danger={item().key === "delete" || item().key === "report"}
                                    keep_open={item().keep_open === true}
                                    on_click={() => {
                                        item().run();
                                    }}
                                />
                            )}
                        </For>
                    </div>
                )}
            </For>
        </div>
    );
}
