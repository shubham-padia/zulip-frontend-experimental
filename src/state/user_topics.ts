// The user's visibility policies for topics, as in zulip/zulip's
// web/src/user_topics.ts (Apache-2.0).

import type {AppState, VisibilityPolicy} from "./types.ts";

// The API's numbers for the policies. 0, "none", is no entry.
const policy_by_number = new Map<number, VisibilityPolicy>([
    [1, "muted"],
    [2, "unmuted"],
    [3, "followed"],
]);

export function convert_visibility_policy(visibility_policy: number): VisibilityPolicy | undefined {
    return policy_by_number.get(visibility_policy);
}

// The API's number for a policy, or 0 for none.
export function visibility_policy_number(policy: VisibilityPolicy | undefined): number {
    return policy_by_number.entries().find(([, value]) => value === policy)?.[0] ?? 0;
}

export function get_visibility_policy(
    state: Pick<AppState, "user_topics">,
    channel_id: number,
    topic: string,
): VisibilityPolicy | undefined {
    return state.user_topics[channel_id]?.[topic.toLowerCase()];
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
    return is_policy_visible_in_home(
        state,
        channel_id,
        get_visibility_policy(state, channel_id, topic),
    );
}

// The same for a topic with this policy.
export function is_policy_visible_in_home(
    state: Pick<AppState, "channels">,
    channel_id: number,
    policy: VisibilityPolicy | undefined,
): boolean {
    if (policy === "muted") {
        return false;
    }
    return state.channels[channel_id]?.is_muted !== true || policy !== undefined;
}

// Sets a topic's policy; undefined removes it.
export function set_visibility_policy(
    draft: AppState,
    channel_id: number,
    topic: string,
    policy: VisibilityPolicy | undefined,
): void {
    const key = topic.toLowerCase();
    if (policy !== undefined) {
        (draft.user_topics[channel_id] ??= {})[key] = policy;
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
