// Builds the client state from a POST /register response.

import type {RegisterResponse, ServerSubscription, ServerUser} from "../api/register.ts";

import type {AppState, Channel, TopicSummary, User} from "./types.ts";

export function convert_subscription(subscription: ServerSubscription): Channel {
    return {
        stream_id: subscription.stream_id,
        name: subscription.name,
        description: subscription.description,
        rendered_description: subscription.rendered_description,
        color: subscription.color,
        invite_only: subscription.invite_only,
        is_web_public: subscription.is_web_public,
        is_muted: subscription.is_muted,
        pin_to_top: subscription.pin_to_top,
        topics_policy: subscription.topics_policy ?? "inherit",
    };
}

export function convert_user(user: ServerUser, is_active: boolean): User {
    return {
        user_id: user.user_id,
        full_name: user.full_name,
        email: user.email,
        avatar_url: user.avatar_url ?? null,
        is_bot: user.is_bot,
        is_active,
    };
}

export function build_initial_state(response: RegisterResponse): AppState {
    const users: Record<number, User> = {};
    for (const user of response.realm_non_active_users) {
        users[user.user_id] = convert_user(user, false);
    }
    for (const user of [...response.realm_users, ...response.cross_realm_bots]) {
        users[user.user_id] = convert_user(user, true);
    }

    const channels: Record<number, Channel> = {};
    const topics: Record<number, TopicSummary[]> = {};
    for (const subscription of response.subscriptions) {
        channels[subscription.stream_id] = convert_subscription(subscription);
        topics[subscription.stream_id] = [];
    }

    const unread_message_ids: Record<number, true> = {};
    const unread_channel_messages: AppState["unread_channel_messages"] = {};
    const unread_msgs = response.unread_msgs;
    for (const {stream_id, topic, unread_message_ids: ids} of unread_msgs.streams) {
        for (const message_id of ids) {
            unread_message_ids[message_id] = true;
            unread_channel_messages[message_id] = {stream_id, topic};
        }
        // Until a channel's topics are fetched, its topics with unread
        // messages are the ones known.
        topics[stream_id]?.push({topic, max_message_id: Math.max(...ids)});
    }
    for (const {unread_message_ids: ids} of [...unread_msgs.pms, ...unread_msgs.huddles]) {
        for (const message_id of ids) {
            unread_message_ids[message_id] = true;
        }
    }
    for (const channel_topics of Object.values(topics)) {
        channel_topics.sort((a, b) => b.max_message_id - a.max_message_id);
    }

    return {
        realm: {
            realm_name: response.realm_name,
            realm_icon_url: response.realm_icon_url,
            // The register response has no realm id. Temporary upload
            // URLs take it from the file's path instead.
            realm_id: 0,
            zulip_feature_level: response.zulip_feature_level,
            max_message_length: response.max_message_length,
            max_topic_length: response.max_topic_length,
            realm_topics_policy:
                response.realm_topics_policy ??
                (response.realm_mandatory_topics === true
                    ? "disable_empty_topic"
                    : "allow_empty_topic"),
            realm_empty_topic_display_name: response.realm_empty_topic_display_name,
        },
        current_user_id: response.user_id,
        users,
        channels,
        topics,
        messages: {},
        narrows: {},
        unread_message_ids,
        unread_channel_messages,
        user_settings: {
            enter_sends: response.user_settings.enter_sends,
            twenty_four_hour_time: response.user_settings.twenty_four_hour_time,
        },
    };
}
