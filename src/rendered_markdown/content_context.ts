import {vivid_channel_color} from "../channel_color.ts";
import {find_channel, subscription_color} from "../state/channel_info.ts";
import type {AppState} from "../state/types.ts";
import {is_user_in_group} from "../state/user_groups.ts";
import {get_display_group_name} from "../typeahead/people_ranking.ts";
import {user_avatar_url} from "../typeahead/person_typeahead_item.tsx";

import type {PostprocessContext} from "./postprocess_content.ts";
import {image_preview_settings} from "./thumbnail.ts";

// A user group, as a mention of it in content shows it.
function content_user_group(
    group_id: number,
    state: AppState,
): {name: string; has_current_user: boolean} | undefined {
    const group = state.user_groups[group_id];
    return (
        group && {
            name: get_display_group_name(group.name),
            has_current_user: is_user_in_group(group_id, state.current_user_id, state),
        }
    );
}

// What the server's rendered HTML takes from the app's state. It is
// for text that is not a message, such as a channel's description;
// a message adds what the server says about it.
export function content_context(state: AppState): PostprocessContext {
    return {
        current_user_id: state.current_user_id,
        is_stream_wildcard_mentioned: false,
        is_topic_wildcard_mentioned: false,
        user_full_name: (user_id) => state.users[user_id]?.full_name,
        user_avatar_url(user_id) {
            const user = state.users[user_id];
            return user && user_avatar_url(user);
        },
        // Mentions of guests say "(guest)" where the organization
        // asks for it.
        show_guest_indicator: (user_id) =>
            state.realm.realm_enable_guest_user_indicator &&
            state.users[user_id]?.is_guest === true,
        user_group: (group_id) => content_user_group(group_id, state),
        channel: (channel_id) => find_channel(state, channel_id),
        channel_color: (channel_id) => vivid_channel_color(subscription_color(state, channel_id)),
        empty_topic_display_name: state.realm.realm_empty_topic_display_name,
        twenty_four_hour_time: state.user_settings.twenty_four_hour_time,
        image_previews: image_preview_settings(state.settings_data),
        emojiset: state.user_settings.emojiset,
    };
}
