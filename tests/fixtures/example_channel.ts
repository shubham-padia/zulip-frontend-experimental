// Example channels, like web/tests/lib/example_stream.cjs in
// zulip/zulip.

import type {Channel, ChannelInfo} from "../../src/state/types.ts";

import {system_group_ids} from "./example_group.ts";

// A channel the user is not subscribed to. Its permission groups
// are 9, role:nobody on the development server, so that only the
// channel's privacy decides who may subscribe. As on the server,
// everyone, 15, may post and start topics.
export function make_channel_info(fields: Partial<ChannelInfo> & {stream_id: number}): ChannelInfo {
    return {
        name: `channel ${fields.stream_id}`,
        description: "",
        rendered_description: "",
        invite_only: false,
        is_web_public: false,
        folder_id: null,
        is_recently_active: true,
        topics_policy: "inherit",
        default_code_block_language: "",
        subscriber_count: 3,
        can_subscribe_group: system_group_ids.nobody,
        can_add_subscribers_group: system_group_ids.nobody,
        can_administer_channel_group: system_group_ids.nobody,
        can_move_messages_out_of_channel_group: system_group_ids.nobody,
        can_move_messages_within_channel_group: system_group_ids.nobody,
        can_delete_any_message_group: system_group_ids.nobody,
        can_delete_own_message_group: system_group_ids.nobody,
        can_send_message_group: system_group_ids.everyone,
        can_remove_subscribers_group: system_group_ids.nobody,
        can_resolve_topics_group: system_group_ids.nobody,
        can_create_topic_group: system_group_ids.everyone,
        history_public_to_subscribers: true,
        date_created: 1_764_000_000,
        creator_id: null,
        message_retention_days: null,
        stream_weekly_traffic: null,
        default_push_notifications: false,
        is_archived: false,
        ...fields,
    };
}

export function make_channel(fields: Partial<Channel> & {stream_id: number}): Channel {
    return {
        ...make_channel_info(fields),
        color: "#76ce90",
        is_muted: false,
        pin_to_top: false,
        is_newly_subscribed: false,
        desktop_notifications: null,
        audible_notifications: null,
        push_notifications: null,
        email_notifications: null,
        wildcard_mentions_notify: null,
        ...fields,
    };
}
