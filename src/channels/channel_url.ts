// Where a link to a channel leads, as zulip/zulip's
// web/src/hash_util.ts channel_url_by_user_setting (Apache-2.0).

import {is_empty_topic_only_channel} from "../compose/compose_validate.ts";
import {channel_topic_list_hash, narrow_to_hash} from "../narrow_url.ts";
import {get_any_channel} from "../state/channel_info.ts";
import {make_narrow_url_context} from "../state/narrow_url_context.ts";
import type {AppState} from "../state/types.ts";

// The channel's list of topics when the user's
// web_channel_default_view setting asks for it, unless the channel
// has only the empty topic; its feed otherwise.
export function channel_url_by_user_setting(state: AppState, channel_id: number): string {
    const context = make_narrow_url_context(state);
    if (
        state.user_settings.web_channel_default_view === "list_of_topics" &&
        !is_empty_topic_only_channel(get_any_channel(state, channel_id), state.realm)
    ) {
        return channel_topic_list_hash(channel_id, context);
    }
    return narrow_to_hash({kind: "channel", channel_id}, context);
}
