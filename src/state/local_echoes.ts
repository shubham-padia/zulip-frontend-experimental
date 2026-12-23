// The messages that the user sent and the server has not confirmed,
// including those whose send failed, as zulip/zulip's
// web/src/echo_state.ts (Apache-2.0). A conversation that has one is in
// the left sidebar, before those with messages from the server, though
// the server may not know it yet.

import {pm_lookup_key_from_user_ids} from "../people.ts";

import {add_to_narrows, remove_from_narrows} from "./messages.ts";
import type {AppState, ChannelMessage, DirectMessage, Message, TopicSummary} from "./types.ts";

type EchoState = Pick<AppState, "local_echo_ids" | "messages">;

export function add_local_echo(draft: AppState, message: Message): void {
    draft.messages[message.id] = message;
    draft.local_echo_ids.push(message.id);
    add_to_narrows(draft, message);
}

export function remove_local_echo(draft: AppState, local_id: number): void {
    Reflect.deleteProperty(draft.messages, local_id);
    draft.local_echo_ids = draft.local_echo_ids.filter((id) => id !== local_id);
    remove_from_narrows(draft, new Set([local_id]));
}

function local_echoes(state: EchoState): Message[] {
    return state.local_echo_ids
        .map((id) => state.messages[id])
        .filter((message) => message !== undefined);
}

// The channel's topics, newest first, with those of messages being
// sent.
export function topics_with_local_echoes(
    state: EchoState & Pick<AppState, "topics">,
    channel_id: number,
): readonly TopicSummary[] {
    const topics = state.topics[channel_id] ?? [];
    const echoes = local_echoes(state).filter(
        (message): message is ChannelMessage =>
            message.type === "stream" && message.stream_id === channel_id,
    );
    if (echoes.length === 0) {
        return topics;
    }
    const newest_by_topic = new Map<string, TopicSummary>();
    for (const {topic, id} of echoes.toReversed()) {
        const key = topic.toLowerCase();
        if (!newest_by_topic.has(key)) {
            newest_by_topic.set(key, {topic, max_message_id: id});
        }
    }
    return [
        ...newest_by_topic.values(),
        ...topics.filter(({topic}) => !newest_by_topic.has(topic.toLowerCase())),
    ];
}

// The keys of the recent direct message conversations, newest first,
// with those of messages being sent.
export function dm_conversations_with_local_echoes(
    state: EchoState & Pick<AppState, "recent_dm_conversations" | "current_user_id">,
): string[] {
    const echoed = local_echoes(state)
        .filter((message): message is DirectMessage => message.type === "private")
        .toReversed()
        .map((message) =>
            pm_lookup_key_from_user_ids(message.recipient_ids, state.current_user_id),
        );
    const recent = Object.entries(state.recent_dm_conversations)
        .toSorted(([, a], [, b]) => b - a)
        .map(([key]) => key);
    return [...new Set([...echoed, ...recent])];
}
