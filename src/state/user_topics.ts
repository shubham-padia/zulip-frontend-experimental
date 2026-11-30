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
