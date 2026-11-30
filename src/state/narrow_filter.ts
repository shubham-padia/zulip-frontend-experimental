// Which messages belong to a narrow, with the semantics of
// zulip/zulip's web/src/filter.ts (Apache-2.0), and the server
// narrow terms that fetch them.

import type {NarrowTerm} from "../api/messages.ts";
import type {Narrow} from "../narrow_url.ts";
import {sorted_other_user_ids} from "../narrow_url.ts";

import type {AppState} from "./types.ts";

// Where a message is: enough to tell which narrows it belongs to.
export type MessagePlace =
    {type: "stream"; stream_id: number; topic: string} | {type: "private"; recipient_ids: number[]};

// The other participants of a direct message, sorted, as in a "dm"
// Narrow.
export function dm_user_ids(recipient_ids: number[], current_user_id: number): number[] {
    return sorted_other_user_ids(recipient_ids, current_user_id);
}

export function narrow_terms(narrow: Narrow): NarrowTerm[] {
    switch (narrow.kind) {
        case "combined_feed":
            return [{operator: "in", operand: "home"}];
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
    if (key === "combined_feed") {
        return {kind: "combined_feed"};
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

function same_user_ids(a: number[], b: number[]): boolean {
    return a.length === b.length && a.every((user_id, index) => user_id === b[index]);
}

export function message_matches_narrow(
    message: MessagePlace,
    narrow: Narrow,
    state: Pick<AppState, "channels" | "current_user_id">,
): boolean {
    switch (narrow.kind) {
        case "combined_feed":
            // The combined feed is "in:home". Without per-topic
            // visibility data, that means: not in a muted channel.
            return (
                message.type === "private" || state.channels[message.stream_id]?.is_muted !== true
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
        same_user_ids(dm_user_ids(message.recipient_ids, state.current_user_id), narrow.user_ids)
    );
}
