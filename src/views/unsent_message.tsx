// A message that is not in a conversation yet, such as a draft, as
// the feed will show it: its conversation's header on a card, and
// below it the sender's picture and name, the time and the text. The
// styles are the feed's own.

import "../message_feed/message_feed.css";
import "../message_feed/message_row.css";
import "../message_feed/recipient_header.css";
import "./unsent_message.css";

import type {JSX} from "@solidjs/web";
import {Show, createMemo} from "solid-js";

import {channel_name_color, vivid_channel_color} from "../channel_color.ts";
import {ConversationIcon} from "../conversation_icon.tsx";
import {ChannelIcon, ChevronRightIcon} from "../icons.tsx";
import {use_app} from "../state/app_context.ts";
import {find_channel, subscription_color} from "../state/channel_info.ts";
import {UserPicture} from "../user_picture/user_picture.tsx";

export function UnsentChannelHeader(props: {
    // Undefined while no channel is chosen.
    channel_id: number | undefined;
    // Instead of the name of a channel that is not known.
    unknown_channel: string;
    topic: JSX.Element;
    is_empty_topic: boolean;
    // At the header's end.
    date: JSX.Element;
}): JSX.Element {
    const {state} = use_app();
    const channel = createMemo(() =>
        props.channel_id === undefined ? undefined : find_channel(state, props.channel_id),
    );
    const color = (): string | undefined =>
        props.channel_id === undefined ? undefined : subscription_color(state, props.channel_id);
    return (
        <div
            class="recipient-header recipient-header-channel"
            style={{
                "--color-recipient-channel": vivid_channel_color(color()),
                "--color-recipient-channel-name-light": channel_name_color(color(), "light"),
                "--color-recipient-channel-name-dark": channel_name_color(color(), "dark"),
            }}
        >
            <span class="recipient-header-channel-name">
                <ChannelIcon
                    class="recipient-header-channel-icon channel-sign"
                    channel={channel()}
                />
                <span
                    dir="auto"
                    class={[
                        "recipient-header-channel-label",
                        {"unsent-message-unknown": channel() === undefined},
                    ]}
                >
                    {channel()?.name ?? props.unknown_channel}
                </span>
            </span>
            <ChevronRightIcon class="recipient-header-separator" />
            <span
                dir="auto"
                class={[
                    "recipient-header-topic",
                    {"recipient-header-topic-empty": props.is_empty_topic},
                ]}
            >
                {props.topic}
            </span>
            <span class="unsent-message-date">{props.date}</span>
        </div>
    );
}

export function UnsentDirectMessageHeader(props: {
    user_ids: number[];
    label: string;
    // Whether the label says that nobody is chosen.
    is_unknown?: boolean;
    date: JSX.Element;
}): JSX.Element {
    return (
        <div class="recipient-header recipient-header-dm">
            <ConversationIcon user_ids={props.user_ids} class="recipient-header-dm-icon" />
            <span
                class={[
                    "recipient-header-dm-label",
                    {"unsent-message-unknown": props.is_unknown === true},
                ]}
            >
                {props.label}
            </span>
            <span class="unsent-message-date">{props.date}</span>
        </div>
    );
}

// The message below the header.
export function UnsentMessage(props: {
    sender_id: number | undefined;
    // For a sender whom the client does not know.
    sender_name?: string;
    time: JSX.Element;
    // The buttons before the time.
    controls: JSX.Element;
    // The text.
    children: JSX.Element;
}): JSX.Element {
    const {state} = use_app();
    const sender = createMemo(() =>
        props.sender_id === undefined ? undefined : state.users[props.sender_id],
    );
    return (
        <div class="recipient-block-messages">
            <div class="message-row message-row-includes-sender unsent-message-row">
                <Show when={sender()}>
                    {(user) => (
                        <UserPicture
                            class="message-avatar"
                            user_id={user().user_id}
                            loading="lazy"
                            width="36"
                            height="36"
                        />
                    )}
                </Show>
                <span class="message-sender">
                    <span dir="auto" class="message-sender-name">
                        {sender()?.full_name ?? props.sender_name}
                    </span>
                </span>
                <span class="message-time">{props.time}</span>
                <div class="message-body">{props.children}</div>
                {/* After the text, so that Tab goes from a message to its
                    own buttons. */}
                <span class="unsent-message-controls">{props.controls}</span>
            </div>
        </div>
    );
}
