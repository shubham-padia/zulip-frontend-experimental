// Which topics messages in a channel may go to, ported from
// zulip/zulip's web/src/stream_data.ts (Apache-2.0).

import type {GroupsState} from "./permissions.ts";
import {has_group_permission} from "./permissions.ts";
import type {Channel, ChannelInfo, Realm} from "./types.ts";

function channel_topics_policy(
    channel: ChannelInfo,
    realm: Realm,
): Exclude<Channel["topics_policy"], "inherit"> {
    return channel.topics_policy === "inherit" ? realm.realm_topics_policy : channel.topics_policy;
}

// As Zulip's stream_data.can_use_empty_topic. Zulip also checks the
// channel's can_create_topic_group permission, which the app state
// does not carry; everyone may create topics by default.
export function can_use_empty_topic(channel: ChannelInfo | undefined, realm: Realm): boolean {
    if (channel === undefined) {
        return false;
    }
    return channel_topics_policy(channel, realm) !== "disable_empty_topic";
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
    return has_group_permission(state, channel.can_create_topic_group, true);
}
