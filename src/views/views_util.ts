// What Inbox and Recent conversations share, as in zulip/zulip's
// web/src/views_util.ts (Apache-2.0).

import * as z from "zod/mini";

import {$t} from "../i18n.ts";
import {channel_topic_list_hash} from "../narrow_url.ts";
import {make_narrow_url_context} from "../state/narrow_url_context.ts";
import type {AppState, VisibilityPolicy} from "../state/types.ts";
import {get_visibility_policy, is_topic_visible_in_home} from "../state/user_topics.ts";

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
    state: Pick<AppState, "channels" | "user_topics">,
    filter: TopicsFilter,
    channel_id: number,
    topic: string,
): boolean {
    switch (filter) {
        case "followed_topics":
            return get_visibility_policy(state, channel_id, topic) === "followed";
        case "unmuted_topics":
            return is_topic_visible_in_home(state, channel_id, topic);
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
    const policy = get_visibility_policy(state, channel_id, topic);
    if (state.channels[channel_id]?.is_muted === true) {
        return policy === "unmuted" || policy === "followed" ? undefined : "unmuted";
    }
    return policy === "muted" ? undefined : "muted";
}

// Reads a JSON value saved in localStorage, or undefined if there is
// none, it does not parse, or storage is blocked.
export function load_saved<T>(key: string, schema: z.ZodMiniType<T>): T | undefined {
    try {
        const text = localStorage.getItem(key);
        if (text === null) {
            return undefined;
        }
        const result = schema.safeParse(JSON.parse(text));
        return result.success ? result.data : undefined;
    } catch {
        return undefined;
    }
}

export function save(key: string, value: unknown): void {
    try {
        localStorage.setItem(key, JSON.stringify(value));
    } catch {
        // Storage can be blocked; the choice lasts until a reload.
    }
}

// Y on a topic's row goes to its channel's list of topics, as the
// web app's list_of_channel_topics hotkey in Inbox and Recent
// conversations. Returns whether it did.
export function go_to_focused_channel_topics(event: KeyboardEvent, state: AppState): boolean {
    const target = event.target;
    if (
        event.key !== "y" ||
        event.shiftKey ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        !(target instanceof HTMLElement)
    ) {
        return false;
    }
    const row = target.closest<HTMLElement>("[data-channel-id]");
    const channel_id = Number(row?.dataset["channelId"]);
    if (state.channels[channel_id] === undefined) {
        return false;
    }
    event.preventDefault();
    window.location.hash = channel_topic_list_hash(channel_id, make_narrow_url_context(state));
    return true;
}
