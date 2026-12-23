// Where a topic begins: its name in large, and who started it.

import "./topic_start.css";

import type {JSX} from "@solidjs/web";
import {Show, createMemo} from "solid-js";

import {vivid_channel_color} from "../channel_color.ts";
import {$t_parts} from "../i18n.ts";
import {ChannelIcon} from "../icons.tsx";
import {is_user_muted} from "../muted_users.ts";
import type {Narrow} from "../narrow_url.ts";
import {use_app} from "../state/app_context.ts";
import {find_channel, subscription_color} from "../state/channel_info.ts";
import {narrow_key} from "../state/narrow_key.ts";
import type {AppState, ChannelInfo} from "../state/types.ts";
import {TopicLabel} from "../topic_label.tsx";

type TopicStartData = {channel: ChannelInfo; topic: string; sender_name: string};

// Undefined where the first message that the user can see may not be
// the topic's first, and for messages without a topic.
export function topic_start(state: AppState, narrow: Narrow): TopicStartData | undefined {
    const narrow_messages = state.narrows[narrow_key(narrow)];
    if (
        narrow.kind !== "topic" ||
        narrow.topic === "" ||
        narrow_messages?.found_oldest !== true ||
        narrow_messages.history_limited
    ) {
        return undefined;
    }
    const channel = find_channel(state, narrow.channel_id);
    const message = state.messages[narrow_messages.message_ids[0] ?? -1];
    if (
        channel?.history_public_to_subscribers !== true ||
        message === undefined ||
        is_user_muted(state, message.sender_id)
    ) {
        return undefined;
    }
    return {
        channel,
        topic: narrow.topic,
        sender_name: state.users[message.sender_id]?.full_name ?? message.sender_full_name,
    };
}

export function TopicStart(props: {narrow: Narrow}): JSX.Element {
    const {state} = use_app();
    const start = createMemo(() => topic_start(state, props.narrow));
    return (
        <Show when={start()}>
            {(start) => (
                <div class="topic-start">
                    <span
                        style={{
                            color: vivid_channel_color(
                                subscription_color(state, start().channel.stream_id),
                            ),
                        }}
                    >
                        <ChannelIcon class="topic-start-icon" channel={start().channel} />
                    </span>
                    <h2 class="topic-start-name" dir="auto">
                        <TopicLabel topic={start().topic} />
                    </h2>
                    <p class="topic-start-text">
                        {$t_parts<JSX.Element>(
                            {
                                defaultMessage:
                                    "{full_name} started this topic in <z-channel>{channel_name}</z-channel>.",
                            },
                            {
                                full_name: start().sender_name,
                                channel_name: start().channel.name,
                                "z-channel": (parts) => (
                                    <span class="topic-start-channel">{parts}</span>
                                ),
                            },
                        )}
                    </p>
                </div>
            )}
        </Show>
    );
}
