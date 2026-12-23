// The texts and links around the users in the right sidebar's list, as
// zulip/zulip's buddy_list.ts (Apache-2.0).

import {has_metadata_access} from "../channels/channel_permissions.ts";
import {channels_settings_edit_url} from "../channels/channels_route.ts";
import {$t} from "../i18n.ts";
import {find_channel} from "../state/channel_info.ts";
import type {AppState} from "../state/types.ts";

import type {BuddyListData} from "./buddy_data.ts";

export function participants_text(count: number): string {
    return $t(
        {defaultMessage: "{N, plural, one {# participant} other {# participants}}"},
        {N: count},
    );
}

// The section of the channel's or conversation's users, without the
// participants of the topic.
export function users_matching_view_tooltip(
    state: AppState,
    count: number,
    channel_id: number | undefined,
): string {
    if (channel_id === undefined) {
        return participants_text(count);
    }
    // Without the list of subscribers, the server's count of them
    // is all that is known.
    const total = find_channel(state, channel_id)?.subscriber_count;
    if (state.channel_subscribers[channel_id]?.status === "failed" && total !== undefined) {
        return $t(
            {
                defaultMessage: "{N, plural, one {# total subscriber} other {# total subscribers}}",
            },
            {N: total},
        );
    }
    return $t(
        {defaultMessage: "{N, plural, one {# other subscriber} other {# other subscribers}}"},
        {N: count},
    );
}

export function users_matching_view_empty_message(data: BuddyListData): string | undefined {
    if (!data.is_channel_view) {
        return undefined;
    }
    return data.counts.participants > 0
        ? $t({defaultMessage: "No other subscribers."})
        : $t({defaultMessage: "No subscribers."});
}

export function all_subscribers_link(
    state: AppState,
    channel_id: number | undefined,
): {label: string; href: string} | undefined {
    const channel = channel_id === undefined ? undefined : find_channel(state, channel_id);
    if (channel === undefined || !has_metadata_access(state, channel)) {
        return undefined;
    }
    return {
        label: $t({defaultMessage: "View all subscribers"}),
        href: channels_settings_edit_url(channel, "subscribers"),
    };
}
