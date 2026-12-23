// What the topic menu offers, as zulip/zulip's
// popover_menus_data.get_topic_popover_content_context and
// left_sidebar_topic_actions_popover.hbs (Apache-2.0), with the
// items this client supports.

import * as z from "zod/mini";

import {group_setting_value_schema} from "../api/register.ts";
import type {Narrow} from "../narrow_url.ts";
import {is_resolved} from "../resolved_topic.ts";
import {read_setting, read_user_setting} from "../settings/settings_data.ts";
import {get_channel_info} from "../state/channel_info.ts";
import {
    can_delete_topic,
    can_move_topic,
    can_rename_topic,
    can_resolve_topics,
} from "../state/message_permissions.ts";
import {narrow_key} from "../state/narrow_key.ts";
import {user_has_permission_for_group_setting} from "../state/permissions.ts";
import type {AppState, VisibilityPolicy} from "../state/types.ts";
import {get_topic_visibility_policy} from "../state/user_topics.ts";
import {name_key} from "../util.ts";

import {topic_links_from, topic_links_to} from "./topic_links_data.ts";

export type TopicPopoverItem =
    | "summarize"
    | "unstar_all"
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
    // Whether the topic is known to have no messages, so that the
    // menu says so in place of its items.
    is_topic_empty: boolean;
    // The items, in groups.
    groups: TopicPopoverItem[][];
};

type TopicPopoverState = Pick<
    AppState,
    | "is_spectator"
    | "realm"
    | "channels"
    | "unsubscribed_channels"
    | "archived_channels"
    | "users"
    | "user_groups"
    | "current_user_id"
    | "user_topics"
    | "unread_topic_counts"
    | "starred_message_ids"
    | "messages"
    | "narrows"
>;

// As starred_messages.get_count_in_topic, from the starred messages
// the client has; the menu may miss one it has not fetched.
function has_starred_messages(
    state: TopicPopoverState,
    channel_id: number,
    topic: string,
): boolean {
    const key = topic.toLowerCase();
    return Object.keys(state.starred_message_ids).some((id) => {
        const message = state.messages[Number(id)];
        return (
            message?.type === "stream" &&
            message.stream_id === channel_id &&
            message.topic.toLowerCase() === key
        );
    });
}

// As popover_menus_data.is_topic_definitely_empty: only the view of
// the topic itself, once it found the oldest message, knows that the
// topic is empty, such as after its messages were moved away.
function is_topic_definitely_empty(
    state: TopicPopoverState,
    channel_id: number,
    topic: string,
    current_narrow: Narrow | undefined,
): boolean {
    if (
        current_narrow?.kind !== "topic" ||
        current_narrow.channel_id !== channel_id ||
        current_narrow.topic !== topic
    ) {
        return false;
    }
    const messages = state.narrows[narrow_key(current_narrow)];
    return messages !== undefined && messages.message_ids.length === 0 && messages.found_oldest;
}

// As the web app's settings_data.user_can_summarize_topics, for
// users who do not hide the AI features.
function can_summarize_topics(state: AppState): boolean {
    const data = state.settings_data;
    if (
        state.is_spectator ||
        read_setting(data, "server_can_summarize_topics", z.boolean()) !== true ||
        read_user_setting(data, "hide_ai_features", z.boolean()) === true
    ) {
        return false;
    }
    const group = read_setting(
        data,
        "realm_can_summarize_topics_group",
        group_setting_value_schema,
    );
    return (
        group !== undefined &&
        user_has_permission_for_group_setting(group, "can_summarize_topics_group", "realm", state)
    );
}

// The items about reading the topic, and its link.
function read_items(state: AppState, channel_id: number, topic: string): TopicPopoverItem[] {
    const has_unread = (state.unread_topic_counts[channel_id]?.[name_key(topic)] ?? 0) > 0;
    // As in the web app, "View links" shows while the loaded
    // messages link to or from the topic.
    const has_links =
        topic_links_from(state, channel_id, topic).length > 0 ||
        topic_links_to(state, channel_id, topic).length > 0;
    const read: TopicPopoverItem[] = can_summarize_topics(state) ? ["summarize"] : [];
    if (has_starred_messages(state, channel_id, topic)) {
        read.push("unstar_all");
    }
    if (!state.is_spectator) {
        read.push(has_unread ? "mark_as_read" : "mark_as_unread");
    }
    if (has_links) {
        read.push("view_links");
    }
    read.push("copy_link");
    return read;
}

// As the web app's topic menu with stream_archived or for spectators:
// no visibility picker, and nothing that changes the topic.
function read_only_topic_popover_data(
    state: AppState,
    channel_id: number,
    topic: string,
    current_narrow: Narrow | undefined,
): TopicPopoverData {
    const is_topic_empty = is_topic_definitely_empty(state, channel_id, topic, current_narrow);
    return {
        visibility_policy: undefined,
        visibility_options: [],
        is_topic_empty,
        groups: is_topic_empty ? [] : [read_items(state, channel_id, topic)],
    };
}

// The menu of a topic, or undefined if the user cannot see its
// channel. The narrow on screen tells whether the topic is empty.
export function topic_popover_data(
    state: AppState,
    channel_id: number,
    topic: string,
    current_narrow: Narrow | undefined,
): TopicPopoverData | undefined {
    const channel = get_channel_info(state, channel_id);
    if (channel === undefined) {
        return state.archived_channels[channel_id] === undefined
            ? undefined
            : read_only_topic_popover_data(state, channel_id, topic, current_narrow);
    }
    if (state.is_spectator) {
        return read_only_topic_popover_data(state, channel_id, topic, current_narrow);
    }
    const visibility_policy = get_topic_visibility_policy(state, channel_id, topic);
    // As in the web app, "Unmute" is offered only where it differs
    // from the default: in a muted channel, or for an unmuted topic.
    const offers_unmute =
        state.channels[channel_id]?.is_muted === true || visibility_policy === "unmuted";
    const visibility_options: (VisibilityPolicy | undefined)[] = offers_unmute
        ? ["muted", undefined, "unmuted", "followed"]
        : ["muted", undefined, "followed"];

    if (is_topic_definitely_empty(state, channel_id, topic, current_narrow)) {
        return {visibility_policy, visibility_options, is_topic_empty: true, groups: []};
    }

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
    const groups: TopicPopoverItem[][] = [read_items(state, channel_id, topic)];
    if (change.length > 0) {
        groups.push(change);
    }
    return {visibility_policy, visibility_options, is_topic_empty: false, groups};
}
