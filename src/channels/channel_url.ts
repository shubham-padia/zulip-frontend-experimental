// Where a link to a channel leads, as zulip/zulip's
// web/src/hash_util.ts channel_url_by_user_setting (Apache-2.0).

import {by_channel_topic_list_url, narrow_to_hash} from "../narrow_url.ts";
import {find_channel} from "../state/channel_info.ts";
import {make_narrow_url_context} from "../state/narrow_url_context.ts";
import {is_empty_topic_only_channel} from "../state/topics_policy.ts";
import type {AppState} from "../state/types.ts";

// Whether a link to the channel leads to its list of topics, as the
// user's web_channel_default_view setting asks for, unless the channel
// has only the empty topic.
export function channel_link_opens_topic_list(state: AppState, channel_id: number): boolean {
    return (
        state.user_settings.web_channel_default_view === "list_of_topics" &&
        !is_empty_topic_only_channel(find_channel(state, channel_id), state.realm)
    );
}

// The channel's list of topics, or its feed.
export function channel_url_by_user_setting(state: AppState, channel_id: number): string {
    const context = make_narrow_url_context(state);
    if (channel_link_opens_topic_list(state, channel_id)) {
        return by_channel_topic_list_url(channel_id, context);
    }
    return narrow_to_hash({kind: "channel", channel_id}, context);
}
