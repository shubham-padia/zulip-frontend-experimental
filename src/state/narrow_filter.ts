// Which messages belong to a narrow, with the semantics of
// zulip/zulip's web/src/filter.ts (Apache-2.0), and the server
// narrow terms that fetch them.

import type {NarrowTerm} from "../api/messages.ts";
import type {Narrow} from "../narrow_url.ts";
import {sorted_other_user_ids} from "../narrow_url.ts";
import {same_ids} from "../util.ts";

import type {AppState, Message} from "./types.ts";
import {is_topic_visible_in_home} from "./user_topics.ts";

// Where a message is: enough to tell which conversation narrows it
// belongs to. The narrows of its flags, reactions and sender need the
// message itself.
export type MessagePlace =
    {type: "stream"; stream_id: number; topic: string} | {type: "private"; recipient_ids: number[]};

export function narrow_terms(narrow: Narrow, current_user_id: number): NarrowTerm[] {
    switch (narrow.kind) {
        case "combined_feed":
            return [{operator: "in", operand: "home"}];
        case "mentions":
            return [{operator: "is", operand: "mentioned"}];
        case "starred":
            return [{operator: "is", operand: "starred"}];
        case "my_reactions":
            return [
                {operator: "has", operand: "reaction"},
                {operator: "sender", operand: current_user_id},
            ];
        case "channel":
            return [{operator: "channel", operand: narrow.channel_id}];
        case "topic":
            return [
                {operator: "channel", operand: narrow.channel_id},
                {operator: "topic", operand: narrow.topic},
            ];
    }
    return [{operator: "dm", operand: narrow.user_ids}];
}

// The inverse of narrow_key(). Topic keys are lower case, which is
// enough for matching, as topic matching ignores case.
export function narrow_from_key(key: string): Narrow | undefined {
    switch (key) {
        case "combined_feed":
        case "mentions":
        case "starred":
        case "my_reactions":
            return {kind: key};
    }
    const channel_match = /^channel:(\d+)$/.exec(key);
    if (channel_match) {
        return {kind: "channel", channel_id: Number(channel_match[1])};
    }
    const topic_match = /^topic:(\d+):(.*)$/s.exec(key);
    if (topic_match) {
        return {kind: "topic", channel_id: Number(topic_match[1]), topic: topic_match[2]!};
    }
    const dm_match = /^dm:(\d+(?:,\d+)*)$/.exec(key);
    if (dm_match) {
        return {kind: "dm", user_ids: dm_match[1]!.split(",").map(Number)};
    }
    return undefined;
}

export function message_matches_narrow(
    message: MessagePlace | Message,
    narrow: Narrow,
    state: Pick<AppState, "channels" | "current_user_id" | "user_topics">,
): boolean {
    switch (narrow.kind) {
        // As filter.ts, where a message's "mentioned" flag includes
        // wildcard mentions.
        case "mentions":
            return "is_mentioned" in message && message.is_mentioned;
        case "starred":
            return "is_starred" in message && message.is_starred;
        case "my_reactions":
            return (
                "reactions" in message &&
                message.reactions.length > 0 &&
                message.sender_id === state.current_user_id
            );
        case "combined_feed":
            // The combined feed is "in:home", as the web app's
            // filter.ts message_in_home.
            return (
                message.type === "private" ||
                is_topic_visible_in_home(state, message.stream_id, message.topic)
            );
        case "channel":
            return message.type === "stream" && message.stream_id === narrow.channel_id;
        case "topic":
            return (
                message.type === "stream" &&
                message.stream_id === narrow.channel_id &&
                message.topic.toLowerCase() === narrow.topic.toLowerCase()
            );
    }
    return (
        message.type === "private" &&
        same_ids(
            sorted_other_user_ids(message.recipient_ids, state.current_user_id),
            narrow.user_ids,
        )
    );
}
