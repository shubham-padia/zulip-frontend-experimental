// What the topic menu offers, as zulip/zulip's
// popover_menus_data.get_topic_popover_content_context and
// left_sidebar_topic_actions_popover.hbs (Apache-2.0), with the
// items this client supports.

import {is_resolved} from "../resolved_topic.ts";
import {
    can_delete_topic,
    can_move_topic,
    can_rename_topic,
    can_resolve_topics,
} from "../state/message_permissions.ts";
import type {AppState, VisibilityPolicy} from "../state/types.ts";
import {get_visibility_policy} from "../state/user_topics.ts";

import {topic_links_from, topic_links_to} from "./topic_links_data.ts";

export type TopicPopoverItem =
    | "mark_as_read"
    | "mark_as_unread"
    | "view_links"
    | "copy_link"
    | "move"
    | "rename"
    | "resolve"
    | "unresolve"
    | "delete";

export type TopicPopoverData = {
    visibility_policy: VisibilityPolicy | undefined;
    // The policies the picker offers, in order; undefined is the
    // channel's default.
    visibility_options: (VisibilityPolicy | undefined)[];
    // The items, in groups.
    groups: TopicPopoverItem[][];
};

// The menu of a topic of a subscribed channel, or undefined for a
// channel the user is not subscribed to.
export function topic_popover_data(
    state: AppState,
    channel_id: number,
    topic: string,
): TopicPopoverData | undefined {
    const channel = state.channels[channel_id];
    if (channel === undefined) {
        return undefined;
    }
    const visibility_policy = get_visibility_policy(state, channel_id, topic);
    // As in the web app, "Unmute" is offered only where it differs
    // from the default: in a muted channel, or for an unmuted topic.
    const offers_unmute = channel.is_muted || visibility_policy === "unmuted";
    const visibility_options: (VisibilityPolicy | undefined)[] = offers_unmute
        ? ["muted", undefined, "unmuted", "followed"]
        : ["muted", undefined, "followed"];

    const has_unread = (state.unread_topic_counts[channel_id]?.[topic.toLowerCase()] ?? 0) > 0;
    const change: TopicPopoverItem[] = [];
    if (can_move_topic(state, channel)) {
        change.push("move");
    } else if (can_rename_topic(state, channel)) {
        change.push("rename");
    }
    // The empty topic, "general chat", cannot be resolved.
    if (topic !== "" && can_resolve_topics(state, channel)) {
        change.push(is_resolved(topic) ? "unresolve" : "resolve");
    }
    if (can_delete_topic(state)) {
        change.push("delete");
    }
    // As in the web app, "View links" shows while the loaded
    // messages link to or from the topic.
    const has_links =
        topic_links_from(state, channel_id, topic).length > 0 ||
        topic_links_to(state, channel_id, topic).length > 0;
    const groups: TopicPopoverItem[][] = [
        [
            has_unread ? "mark_as_read" : "mark_as_unread",
            ...(has_links ? (["view_links"] satisfies TopicPopoverItem[]) : []),
            "copy_link",
        ],
    ];
    if (change.length > 0) {
        groups.push(change);
    }
    return {visibility_policy, visibility_options, groups};
}
