// The closed compose box: a field to reply, and buttons to start a
// message elsewhere, as zulip/zulip's web/src/compose_closed_ui.ts (Apache-2.0).

import type {JSX} from "@solidjs/web";
import type {Component} from "solid-js";
import {For, Show, createMemo} from "solid-js";

import {$t} from "../i18n.ts";
import {AtSignIcon, PlusIcon, SendDirectMessageIcon, SmileIcon} from "../icons.tsx";
import {isolated_name} from "../layout/page_direction.ts";
import {narrow_place} from "../narrow_place.ts";
import type {Narrow} from "../narrow_url.ts";
import {get_recipient_names, is_conversation_with_self, is_valid_user_id} from "../people.ts";
import {use_app} from "../state/app_context.ts";
import {find_channel} from "../state/channel_info.ts";
import {can_create_new_topics_in_channel} from "../state/topics_policy.ts";
import type {AppState} from "../state/types.ts";
import {get_final_topic_display_name} from "../topics.ts";

import "./compose_box.css";
import type {ComposeStartOptions} from "./compose_state.ts";
import {reply_blocked_reason} from "./reply_permission.ts";

// The label of the closed compose box's reply button, as Zulip's
// compose_closed_ui: it names a conversation, but not a channel, where
// a reply has no topic yet. The narrow is the selected message's, the
// view's, or in Inbox and Recent conversations, the focused row's.
export function reply_button_label(narrow: Narrow | undefined, state: AppState): string {
    const {channel_id, topic, user_ids} = narrow_place(narrow);
    if (user_ids?.every((user_id) => is_valid_user_id(user_id, state)) === true) {
        if (is_conversation_with_self(user_ids, state)) {
            return $t({defaultMessage: "Write yourself a note"});
        }
        return $t(
            {defaultMessage: "Message {recipient_names}"},
            {
                recipient_names: isolated_name(
                    get_recipient_names(user_ids, state, {show_muted_names: true}).join(", "),
                ),
            },
        );
    }
    const channel_name =
        channel_id === undefined ? undefined : find_channel(state, channel_id)?.name;
    if (channel_name === undefined || topic === undefined) {
        return $t({defaultMessage: "Compose message"});
    }
    return $t(
        {defaultMessage: "Message #{channel_name} > {topic_name}"},
        {
            channel_name: isolated_name(channel_name),
            topic_name: isolated_name(get_final_topic_display_name(topic, state.realm)),
        },
    );
}

export type ComposeBarTool = "mention" | "emoji";

function ComposeBarIconButton(props: {
    class: string;
    label: string;
    icon: Component<{class: string}>;
    disabled?: boolean;
    on_click: () => void;
}): JSX.Element {
    return (
        <button
            type="button"
            class={["compose-bar-icon-button", props.class]}
            aria-label={props.label}
            data-tooltip={props.label}
            disabled={props.disabled}
            onClick={() => {
                props.on_click();
            }}
        >
            {props.icon({class: "compose-bar-icon"})}
        </button>
    );
}

// A button that starts a message elsewhere. Where the bar has no room
// for its words, it shows its icon instead.
function ComposeBarStartButton(props: {
    class: string;
    label: string;
    tooltip: string;
    hotkey: string;
    icon: Component<{class: string}>;
    on_click: () => void;
}): JSX.Element {
    return (
        <button
            type="button"
            class={["compose-bar-start-button", props.class]}
            aria-label={props.label}
            data-tooltip={props.tooltip}
            data-tooltip-hotkey={props.hotkey}
            onClick={() => {
                props.on_click();
            }}
        >
            {props.icon({class: "compose-bar-icon"})}
            <span class="compose-bar-start-button-label">{props.label}</span>
        </button>
    );
}

export function ComposeBar(props: {
    // The view's narrow, undefined in views such as Inbox.
    narrow: Narrow | undefined;
    // Where a new message starts.
    start_narrow: Narrow | undefined;
    // The conversation that a reply goes to.
    reply_narrow: Narrow | undefined;
    on_reply: () => void;
    on_start: (options: ComposeStartOptions) => void;
    // Replies, and starts a mention or picks an emoji there.
    on_reply_with: (tool: ComposeBarTool) => void;
}): JSX.Element {
    const {state} = use_app();
    const reply_blocked = createMemo(() => reply_blocked_reason(props.reply_narrow, state));
    // Every second part is a name (isolated_name).
    const label_parts = (): string[] =>
        reply_button_label(props.reply_narrow, state).split(/[\u{2068}\u{2069}]/u);
    // Inbox and Recent conversations select a conversation.
    const reply_tooltip = (): string =>
        props.narrow === undefined
            ? $t({defaultMessage: "Reply to selected conversation"})
            : $t({defaultMessage: "Reply to selected message"});
    const new_conversation_tooltip = (): string => {
        const {channel_id} = narrow_place(props.start_narrow);
        const channel = channel_id === undefined ? undefined : state.channels[channel_id];
        if (channel === undefined) {
            return $t({defaultMessage: "New channel message"});
        }
        return can_create_new_topics_in_channel(state, channel)
            ? $t({defaultMessage: "New topic"})
            : $t({defaultMessage: "New message"});
    };

    return (
        <div class="compose-bar">
            <div class="compose-bar-field">
                <button
                    type="button"
                    class="compose-reply-button"
                    // As Zulip's compose_closed_ui, the button is
                    // disabled where the user may not post.
                    disabled={reply_blocked() !== undefined}
                    data-tooltip={reply_blocked() ?? reply_tooltip()}
                    data-tooltip-hotkey={reply_blocked() === undefined ? "R" : undefined}
                    onClick={() => {
                        props.on_reply();
                    }}
                >
                    <span
                        class={[
                            "compose-reply-button-label",
                            {"compose-reply-button-label-with-names": label_parts().length > 1},
                        ]}
                    >
                        <For each={label_parts()} keyed={false}>
                            {(part, index) => (
                                <Show when={index % 2 === 1} fallback={part()}>
                                    <bdi class="compose-reply-button-name">{part()}</bdi>
                                </Show>
                            )}
                        </For>
                    </span>
                </button>
                <ComposeBarIconButton
                    class="compose-bar-mention-button"
                    label={$t({defaultMessage: "Mention someone"})}
                    icon={AtSignIcon}
                    disabled={reply_blocked() !== undefined}
                    on_click={() => {
                        props.on_reply_with("mention");
                    }}
                />
                <ComposeBarIconButton
                    class="compose-bar-emoji-button"
                    label={$t({defaultMessage: "Add emoji"})}
                    icon={SmileIcon}
                    disabled={reply_blocked() !== undefined}
                    on_click={() => {
                        props.on_reply_with("emoji");
                    }}
                />
                <ComposeBarStartButton
                    class="compose-new-conversation-button"
                    label={$t({defaultMessage: "Start new conversation"})}
                    tooltip={new_conversation_tooltip()}
                    hotkey="C"
                    icon={PlusIcon}
                    on_click={() => {
                        props.on_start({
                            message_type: "channel",
                            trigger: "new_conversation",
                            keep_composebox_empty: true,
                        });
                    }}
                />
            </div>
            <ComposeBarStartButton
                class="compose-new-dm-button"
                label={$t({defaultMessage: "New direct message"})}
                tooltip={$t({defaultMessage: "Start a new DM"})}
                hotkey="X"
                icon={SendDirectMessageIcon}
                on_click={() => {
                    props.on_start({
                        message_type: "dm",
                        trigger: "new_direct_message",
                        keep_composebox_empty: true,
                    });
                }}
            />
            <button
                type="button"
                class="compose-new-message-button"
                aria-label={$t({defaultMessage: "Start new conversation"})}
                data-tooltip={$t({defaultMessage: "Start new conversation"})}
                onClick={() => {
                    // As Zulip's mobile button: no channel or
                    // topic assumed.
                    props.on_start({
                        message_type: "channel",
                        trigger: "new_conversation",
                        channel_id: undefined,
                        keep_composebox_empty: true,
                    });
                }}
            >
                <PlusIcon class="compose-bar-icon" />
            </button>
        </div>
    );
}
