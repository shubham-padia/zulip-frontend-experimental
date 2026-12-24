// Which topics messages in a channel may go to, ported from
// zulip/zulip's web/src/stream_data.ts (Apache-2.0).

import type {GroupsState} from "./permissions.ts";
import {user_has_permission_for_group_setting} from "./permissions.ts";
import type {Realm} from "./realm.ts";
import type {AppState, Channel, ChannelInfo} from "./types.ts";

function channel_topics_policy(
    channel: ChannelInfo,
    realm: Realm,
): Exclude<Channel["topics_policy"], "inherit"> {
    return channel.topics_policy === "inherit" ? realm.realm_topics_policy : channel.topics_policy;
}

// As Zulip's stream_data.is_empty_topic_only_channel: messages in
// the channel can only go to the empty topic.
export function is_empty_topic_only_channel(
    channel: ChannelInfo | undefined,
    realm: Realm,
): boolean {
    if (channel === undefined) {
        return false;
    }
    return channel_topics_policy(channel, realm) === "empty_topic_only";
}

// As stream_data.can_create_new_topics_in_stream.
export function can_create_new_topics_in_channel(
    state: GroupsState,
    channel: ChannelInfo,
): boolean {
    return user_has_permission_for_group_setting(
        channel.can_create_topic_group,
        "can_create_topic_group",
        "stream",
        state,
    );
}

export type TopicsPolicyState = GroupsState & Pick<AppState, "realm" | "topics">;

// As Zulip's stream_data.can_use_empty_topic. Without permission to
// start topics, the empty topic is there to use only once it has
// messages.
export function can_use_empty_topic(
    state: TopicsPolicyState,
    channel: ChannelInfo | undefined,
): boolean {
    if (
        channel === undefined ||
        channel_topics_policy(channel, state.realm) === "disable_empty_topic"
    ) {
        return false;
    }
    return (
        can_create_new_topics_in_channel(state, channel) ||
        (state.topics[channel.stream_id] ?? []).some(({topic}) => topic === "")
    );
}

// Whether a message to this topic would start a topic that the user
// may not start, as Zulip's validate_stream_message checks. Unknown
// topics are left to the server until the channel's are fetched.
export function is_topic_creation_blocked(
    state: TopicsPolicyState & Pick<AppState, "fetched_topics">,
    channel: ChannelInfo,
    topic: string,
): boolean {
    if (
        can_create_new_topics_in_channel(state, channel) ||
        state.fetched_topics[channel.stream_id] === undefined
    ) {
        return false;
    }
    const wanted = topic.trim().toLowerCase();
    return (state.topics[channel.stream_id] ?? []).every(
        (summary) => summary.topic.toLowerCase() !== wanted,
    );
}
