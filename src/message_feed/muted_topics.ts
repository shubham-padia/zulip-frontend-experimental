// Which messages of a narrow a feed shows, leaving out muted topics
// and direct messages with only muted users, as zulip/zulip's
// web/src/message_list_data.ts does, by Filter.excludes_muted_topics
// and Filter.excludes_muted_users (Apache-2.0).

import {is_excluded_for_user_mutes, narrow_excludes_muted_users} from "../muted_users.ts";
import type {Narrow} from "../narrow_url.ts";
import type {AppState} from "../state/types.ts";
import {get_visibility_policy} from "../state/user_topics.ts";

// Whether the narrow's feed leaves out the messages of muted topics:
// every narrow but a topic, a search, direct messages, starred
// messages and the views of muted messages.
export function excludes_muted_topics(narrow: Narrow): boolean {
    switch (narrow.kind) {
        case "topic":
        case "dm":
        case "starred":
            return false;
        case "filter": {
            const has = (operator: string, operand?: string): boolean =>
                narrow.terms.some(
                    (term) =>
                        !term.negated &&
                        term.operator === operator &&
                        (operand === undefined || term.operand === operand),
                );
            return !(
                (has("channel") && has("topic")) ||
                has("search") ||
                has("dm") ||
                has("is", "dm") ||
                has("is", "starred") ||
                has("is", "muted") ||
                narrow.terms.some(
                    (term) => term.negated && term.operator === "in" && term.operand === "home",
                )
            );
        }
    }
    return true;
}

export function visible_message_ids(
    narrow: Narrow,
    message_ids: number[],
    state: Pick<AppState, "messages" | "user_topics" | "current_user_id" | "muted_user_ids">,
): number[] {
    const topic_mutes = excludes_muted_topics(narrow);
    const user_mutes = narrow_excludes_muted_users(narrow);
    // A new list each time, since the state changes its lists in
    // place.
    if (!topic_mutes && !user_mutes) {
        return [...message_ids];
    }
    return message_ids.filter((message_id) => {
        const message = state.messages[message_id];
        if (message === undefined) {
            return true;
        }
        if (user_mutes && is_excluded_for_user_mutes(message, state)) {
            return false;
        }
        return (
            !topic_mutes ||
            message.type !== "stream" ||
            get_visibility_policy(state, message.stream_id, message.topic) !== "muted"
        );
    });
}
