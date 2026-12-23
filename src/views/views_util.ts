// What Inbox and Recent conversations share, as in zulip/zulip's
// web/src/views_util.ts (Apache-2.0).

import * as z from "zod/mini";

import {has_mac_keyboard} from "../compose/compose_textarea.ts";
import {hotkey_name} from "../hotkeys/hotkey_name.ts";
import {$t} from "../i18n.ts";
import {open_channel_topic_list} from "../routing/open_view.ts";
import {subscribed_channel} from "../state/channel_info.ts";
import type {AppState, VisibilityPolicy} from "../state/types.ts";
import {
    get_topic_visibility_policy,
    is_topic_muted,
    is_topic_unmuted_or_followed,
} from "../state/user_topics.ts";

// Which topics a view shows: those the user follows, those that
// are not muted (Zulip's "Standard view"), or all of them.
export const topics_filter_schema = z.enum(["followed_topics", "unmuted_topics", "all_topics"]);
export type TopicsFilter = z.infer<typeof topics_filter_schema>;

export const topics_filters: readonly TopicsFilter[] = topics_filter_schema.options;

export function topics_filter_name(filter: TopicsFilter): string {
    switch (filter) {
        case "followed_topics":
            return $t({defaultMessage: "Followed topics"});
        case "unmuted_topics":
            return $t({defaultMessage: "Standard view"});
    }
    return $t({defaultMessage: "All topics"});
}

// The Inbox view of one channel has no muted channels to include.
export function topics_filter_description(filter: TopicsFilter, channel_view = false): string {
    switch (filter) {
        case "followed_topics":
            return $t({defaultMessage: "Only topics you follow"});
        case "unmuted_topics":
            return $t({defaultMessage: "All unmuted topics"});
    }
    return channel_view
        ? $t({defaultMessage: "Includes muted topics"})
        : $t({defaultMessage: "Includes muted channels and topics"});
}

// Whether a topic passes the filter, as in the web app's
// inbox_ui.filter_should_hide_stream_row: the standard view shows
// what the combined feed shows.
export function topic_passes_filter(
    state: Pick<AppState, "channels" | "archived_channels" | "user_topics">,
    filter: TopicsFilter,
    channel_id: number,
    topic: string,
): boolean {
    return policy_passes_filter(
        state,
        filter,
        channel_id,
        get_topic_visibility_policy(state, channel_id, topic),
    );
}

// The same for a topic with this policy.
export function policy_passes_filter(
    state: Pick<AppState, "channels" | "archived_channels">,
    filter: TopicsFilter,
    channel_id: number,
    policy: VisibilityPolicy | undefined,
): boolean {
    switch (filter) {
        case "followed_topics":
            return policy === "followed";
        case "unmuted_topics":
            // As is_topic_visible_in_home, but an archived channel can
            // be muted too.
            return policy === undefined
                ? subscribed_channel(state, channel_id)?.is_muted !== true
                : policy !== "muted";
    }
    return true;
}

// The policy that Shift+M sets, as the web app's
// user_topics_ui.toggle_topic_visibility_policy: in a muted channel
// it unmutes a topic, or resets an unmuted or followed one; elsewhere
// it mutes a topic, or resets a muted one.
export function toggled_visibility_policy(
    state: Pick<AppState, "channels" | "user_topics">,
    channel_id: number,
    topic: string,
): VisibilityPolicy | undefined {
    if (state.channels[channel_id]?.is_muted === true) {
        return is_topic_unmuted_or_followed(state, channel_id, topic) ? undefined : "unmuted";
    }
    return is_topic_muted(state, channel_id, topic) ? undefined : "muted";
}

// Y on a topic's row goes to its channel's list of topics, as the
// web app's list_of_channel_topics hotkey in Inbox and Recent
// conversations. Returns whether it did.
export function go_to_focused_channel_topics(event: KeyboardEvent, state: AppState): boolean {
    const target = event.target;
    if (hotkey_name(event, has_mac_keyboard()) !== "Y" || !(target instanceof HTMLElement)) {
        return false;
    }
    const row = target.closest<HTMLElement>("[data-channel-id]");
    const channel_id = Number(row?.dataset["channelId"]);
    if (state.channels[channel_id] === undefined) {
        return false;
    }
    event.preventDefault();
    open_channel_topic_list(state, channel_id);
    return true;
}
