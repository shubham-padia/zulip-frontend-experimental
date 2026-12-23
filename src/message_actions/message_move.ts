// What the move dialog decides from the state, as zulip/zulip's
// web/src/stream_popover.ts build_move_topic_to_stream_popover and
// message_util.ts (Apache-2.0): which messages move by default, how
// many move, whether the move merges topics, and what stops it.

import type {Narrow} from "../narrow_url.ts";
import {get_channel_info} from "../state/channel_info.ts";
import {narrow_key} from "../state/narrow_key.ts";
import {
    can_create_new_topics_in_channel,
    can_use_empty_topic,
    is_empty_topic_only_channel,
} from "../state/topics_policy.ts";
import type {AppState, ChannelMessage, MessageMove} from "../state/types.ts";
import {is_topic_name_considered_empty} from "../topics.ts";
import {lower_same, sorted_ids} from "../util.ts";

export type PropagateMode = MessageMove["propagate_mode"];

// Where a message is among its topic's messages.
export type MessagePlacement = "first" | "intermediate" | "last";

export type TopicRef = {stream_id: number; topic: string};

function same_topic(message: ChannelMessage, topic: TopicRef): boolean {
    return message.stream_id === topic.stream_id && lower_same(message.topic, topic.topic);
}

// As the web app's get_message_placement_in_conversation, from the
// view on screen alone: undefined when only the server can tell. A
// search defaults to moving only the message, as for the last one.
export function placement_in_view(
    narrow: Narrow,
    state: Pick<AppState, "narrows" | "messages">,
    message: ChannelMessage,
): MessagePlacement | undefined {
    if (narrow.kind === "filter") {
        return narrow.terms.some((term) => term.operator === "search") ? "last" : undefined;
    }
    // Views that show either all or none of a topic's messages.
    if (narrow.kind !== "topic" && narrow.kind !== "channel" && narrow.kind !== "combined_feed") {
        return undefined;
    }
    const loaded = state.narrows[narrow_key(narrow)];
    if (loaded === undefined) {
        return undefined;
    }
    const ids = loaded.message_ids;
    if (narrow.kind === "topic") {
        if (loaded.found_oldest && ids[0] === message.id) {
            return "first";
        }
        if (loaded.found_newest && ids.at(-1) === message.id) {
            return "last";
        }
        return "intermediate";
    }
    let found_newer = false;
    let found_older = false;
    for (const id of ids) {
        const other = state.messages[id];
        if (other?.type !== "stream" || !same_topic(other, message)) {
            continue;
        }
        found_newer ||= id > message.id;
        found_older ||= id < message.id;
        if (found_newer && found_older) {
            return "intermediate";
        }
    }
    if (loaded.found_newest && !found_newer) {
        return "last";
    }
    if (loaded.found_oldest && !found_older) {
        return "first";
    }
    return undefined;
}

// As the move dialog's template: the last message moves alone, the
// first moves the whole topic, and one in between splits the topic
// there.
const propagate_modes: Record<MessagePlacement, PropagateMode> = {
    first: "change_all",
    intermediate: "change_later",
    last: "change_one",
};

export function propagate_mode_for(placement: MessagePlacement): PropagateMode {
    return propagate_modes[placement];
}

// As the web app's last_propagate_mode_for_conversation: a user who
// chose to move only one message of a topic gets that choice again
// for the topic, for the rest of the session.
const last_propagate_modes = new Map<string, PropagateMode>();

function conversation_key(topic: TopicRef): string {
    return `${topic.stream_id}_${topic.topic}`;
}

export function remember_propagate_mode(topic: TopicRef, mode: PropagateMode): void {
    last_propagate_modes.set(conversation_key(topic), mode);
}

// The default propagate mode for a message at a placement.
export function default_propagate_mode(
    topic: TopicRef,
    placement: MessagePlacement,
): PropagateMode {
    if (last_propagate_modes.get(conversation_key(topic)) === "change_one") {
        return "change_one";
    }
    return propagate_mode_for(placement);
}

// For tests.
export function forget_propagate_modes(): void {
    last_propagate_modes.clear();
}

// As message_util.get_loaded_messages_in_topic: the ids of the
// topic's messages the client has, oldest first.
export function loaded_topic_message_ids(
    state: Pick<AppState, "messages">,
    topic: TopicRef,
): number[] {
    return sorted_ids(
        Object.values(state.messages)
            .filter(
                (message): message is ChannelMessage =>
                    message.type === "stream" &&
                    !message.is_local_echo &&
                    same_topic(message, topic),
            )
            .map((message) => message.id),
    );
}

// The messages the client has of those a move takes, as the web app's
// get_messages_to_be_moved.
function loaded_moved_message_ids(
    state: Pick<AppState, "messages">,
    topic: TopicRef,
    mode: PropagateMode,
    message_id: number | undefined,
): number[] {
    if (mode === "change_one" && message_id !== undefined) {
        return [message_id];
    }
    const ids = loaded_topic_message_ids(state, topic);
    return mode === "change_later" && message_id !== undefined
        ? ids.filter((id) => id >= message_id)
        : ids;
}

// The people who sent the messages that move, and who are not
// subscribed to the channel the messages go to, as the web app's
// warn_unsubscribed_participants. None until the channel's
// subscribers are loaded.
export function unsubscribed_participants(
    state: Pick<AppState, "messages" | "users" | "channel_subscribers">,
    move: {
        from: TopicRef;
        to_channel_id: number;
        mode: PropagateMode;
        message_id: number | undefined;
    },
): number[] {
    const subscribers = state.channel_subscribers[move.to_channel_id];
    if (move.to_channel_id === move.from.stream_id || subscribers?.status !== "loaded") {
        return [];
    }
    const sender_ids = new Set<number>();
    for (const id of loaded_moved_message_ids(state, move.from, move.mode, move.message_id)) {
        const sender = state.users[state.messages[id]?.sender_id ?? -1];
        if (sender?.is_active === true && !sender.is_bot) {
            sender_ids.add(sender.user_id);
        }
    }
    return [...sender_ids].filter((user_id) => subscribers.subscribed[user_id] !== true);
}

// As update_move_messages_count_text: how many messages move, and
// whether that is all of them, which only a view of the topic or its
// channel that reaches the end can tell. Otherwise, the count is of
// the messages the client has, and at least that many move.
export function moved_message_count(
    narrow: Narrow | undefined,
    state: Pick<AppState, "messages" | "narrows">,
    topic: TopicRef,
    mode: PropagateMode,
    message_id: number | undefined,
): {count: number; exact: boolean} {
    if (mode === "change_one") {
        return {count: 1, exact: true};
    }
    const count = loaded_moved_message_ids(state, topic, mode, message_id).length;
    const shows_whole_topic =
        narrow !== undefined &&
        ((narrow.kind === "channel" && narrow.channel_id === topic.stream_id) ||
            (narrow.kind === "topic" &&
                narrow.channel_id === topic.stream_id &&
                narrow.topic === topic.topic));
    const loaded = narrow === undefined ? undefined : state.narrows[narrow_key(narrow)];
    if (!shows_whole_topic || loaded === undefined) {
        return {count, exact: false};
    }
    const exact =
        mode === "change_later" ? loaded.found_newest : loaded.found_newest && loaded.found_oldest;
    return {count, exact};
}

function includes_topic(topics: readonly string[], topic: string): boolean {
    const wanted = topic.trim().toLowerCase();
    return topics.some((other) => other.toLowerCase() === wanted);
}

// The topic the messages end up in: the typed one, the old one where
// the user may not rename it, or general chat in a channel of
// general chat only.
export function destination_topic(
    state: Pick<AppState, "realm" | "channels" | "unsubscribed_channels">,
    options: {channel_id: number; typed_topic: string | undefined; old_topic: string},
): string {
    const channel = get_channel_info(state, options.channel_id);
    if (is_empty_topic_only_channel(channel, state.realm)) {
        return "";
    }
    return (options.typed_topic ?? options.old_topic).trim();
}

// As show_topic_already_exists_warning: whether the messages join a
// topic of the channel that has other messages, which the web app
// warns about. A move of one message, or a rename that changes only
// the case, does not merge.
export function merges_topics(options: {
    mode: PropagateMode;
    old_topic: string;
    new_topic: string;
    // The topics of the channel the messages move to.
    channel_topics: readonly string[];
}): boolean {
    if (options.mode === "change_one") {
        return false;
    }
    if (lower_same(options.new_topic, options.old_topic.trim())) {
        return false;
    }
    return includes_topic(options.channel_topics, options.new_topic);
}

// What stops the user from confirming a move, as
// update_submit_button_disabled_state: no change, an empty topic
// where the channel needs one, or a new topic where the user may
// only use existing ones.
export type MoveBlocker = "unchanged" | "empty_topic" | "new_topic_not_allowed";

export function move_blocker(
    state: Pick<
        AppState,
        | "realm"
        | "channels"
        | "unsubscribed_channels"
        | "topics"
        | "archived_channels"
        | "users"
        | "user_groups"
        | "current_user_id"
    >,
    options: {
        from: TopicRef;
        channel_id: number;
        // The typed topic, or undefined where the user may not
        // rename the topic.
        typed_topic: string | undefined;
        // The channel's topics, or undefined until they are known.
        channel_topics: readonly string[] | undefined;
    },
): MoveBlocker | undefined {
    const channel = get_channel_info(state, options.channel_id);
    const typed = options.typed_topic?.trim();
    if (
        !can_use_empty_topic(state, channel) &&
        typed !== undefined &&
        is_topic_name_considered_empty(typed, state.realm)
    ) {
        return "empty_topic";
    }
    if (
        options.channel_id === options.from.stream_id &&
        (typed === undefined || typed === options.from.topic.trim())
    ) {
        return "unchanged";
    }
    if (
        channel !== undefined &&
        options.channel_topics !== undefined &&
        !can_create_new_topics_in_channel(state, channel) &&
        !includes_topic(options.channel_topics, typed ?? options.from.topic)
    ) {
        return "new_topic_not_allowed";
    }
    return undefined;
}
