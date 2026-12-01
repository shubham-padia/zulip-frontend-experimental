// Which topics have unread mentions, as zulip/zulip's
// web/src/unread.ts (Apache-2.0).

import type {AppState} from "./types.ts";

// The lower-case topics of a channel that have unread messages that
// mention the user, as Zulip's get_topics_with_unread_mentions.
export function topics_with_unread_mentions(
    state: Pick<AppState, "unread_mention_ids" | "unread_channel_messages">,
    channel_id: number,
): Set<string> {
    const topics = new Set<string>();
    for (const message_id of Object.keys(state.unread_mention_ids)) {
        const place = state.unread_channel_messages[Number(message_id)];
        if (place?.stream_id === channel_id) {
            topics.add(place.topic.toLowerCase());
        }
    }
    return topics;
}
