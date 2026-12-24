// The user's visibility policies for topics, as in zulip/zulip's
// web/src/user_topics.ts (Apache-2.0).

import type {ServerUserTopic} from "../api/register.ts";
import {name_key} from "../util.ts";

import type {AppState, UserTopic, VisibilityPolicy} from "./types.ts";

// The API's numbers for the policies. 0, "none", is no entry.
const policy_by_number = new Map<number, VisibilityPolicy>([
    [1, "muted"],
    [2, "unmuted"],
    [3, "followed"],
]);

export function convert_visibility_policy(visibility_policy: number): VisibilityPolicy | undefined {
    return policy_by_number.get(visibility_policy);
}

// Undefined without a policy, or with one this client does not know.
export function convert_user_topic({
    topic_name,
    last_updated,
    visibility_policy,
}: ServerUserTopic): UserTopic | undefined {
    const policy = convert_visibility_policy(visibility_policy);
    return policy && {topic_name, last_updated, visibility_policy: policy};
}

// The API's number for a policy, or 0 for none.
export function visibility_policy_number(policy: VisibilityPolicy | undefined): number {
    return policy_by_number.entries().find(([, value]) => value === policy)?.[0] ?? 0;
}

type UserTopicsState = Pick<AppState, "user_topics">;

export function get_user_topic(
    state: UserTopicsState,
    channel_id: number,
    topic: string,
): UserTopic | undefined {
    return state.user_topics[channel_id]?.[name_key(topic)];
}

export function get_topic_visibility_policy(
    state: UserTopicsState,
    channel_id: number,
    topic: string,
): VisibilityPolicy | undefined {
    return get_user_topic(state, channel_id, topic)?.visibility_policy;
}

export function is_topic_followed(
    state: UserTopicsState,
    channel_id: number,
    topic: string,
): boolean {
    return get_topic_visibility_policy(state, channel_id, topic) === "followed";
}

export function is_topic_muted(state: UserTopicsState, channel_id: number, topic: string): boolean {
    return get_topic_visibility_policy(state, channel_id, topic) === "muted";
}

export function is_topic_unmuted_or_followed(
    state: UserTopicsState,
    channel_id: number,
    topic: string,
): boolean {
    const policy = get_topic_visibility_policy(state, channel_id, topic);
    return policy === "unmuted" || policy === "followed";
}

// Whether a topic's messages are in the combined feed ("in:home"),
// as the web app's user_topics.is_topic_visible_in_home: not if the
// topic is muted, and in a muted channel only if the topic is
// unmuted or followed.
export function is_topic_visible_in_home(
    state: Pick<AppState, "channels" | "user_topics">,
    channel_id: number,
    topic: string,
): boolean {
    if (is_topic_muted(state, channel_id, topic)) {
        return false;
    }
    return (
        state.channels[channel_id]?.is_muted !== true ||
        is_topic_unmuted_or_followed(state, channel_id, topic)
    );
}

// Sets a topic's policy; undefined removes it.
export function set_user_topic(
    draft: AppState,
    channel_id: number,
    topic: string,
    user_topic: UserTopic | undefined,
): void {
    const key = name_key(topic);
    if (user_topic !== undefined) {
        (draft.user_topics[channel_id] ??= {})[key] = user_topic;
        return;
    }
    const channel_topics = draft.user_topics[channel_id];
    if (channel_topics?.[key] === undefined) {
        return;
    }
    Reflect.deleteProperty(channel_topics, key);
    if (Object.keys(channel_topics).length === 0) {
        Reflect.deleteProperty(draft.user_topics, channel_id);
    }
}
