// Keeps a topic where it is listed for a moment after its menu mutes
// it, as zulip/zulip's web/src/user_topics_ui.ts and the
// pending_topic_visibility_updates of web/src/recent_view_ui.ts
// (Apache-2.0). The menu, which is next to the topic's row, can then
// show the choice before the row goes away.

import {createEffect, createSignal, onCleanup} from "solid-js";

import type {AppState, VisibilityPolicy} from "../state/types.ts";
import {get_topic_visibility_policy} from "../state/user_topics.ts";
import {lower_same} from "../util.ts";

export const MUTED_TOPIC_UPDATE_DELAY_MS = 500;

type KeptTopic = {
    channel_id: number;
    topic: string;
    policy: VisibilityPolicy | undefined;
};

// The topic whose menu is open, with its policy before being muted.
const [kept_topic, set_kept_topic] = createSignal<KeptTopic | undefined>(undefined, {
    ownedWrite: true,
});

// For the topic's open menu. Must be called in a reactive owner.
export function keep_topic_visibility_on_mute(
    state: Pick<AppState, "user_topics">,
    topic: () => {channel_id: number; topic: string},
): void {
    createEffect(
        () => ({
            ...topic(),
            policy: get_topic_visibility_policy(state, topic().channel_id, topic().topic),
        }),
        (current) => {
            if (current.policy !== "muted") {
                set_kept_topic(current);
                return undefined;
            }
            const timer = setTimeout(() => {
                set_kept_topic(undefined);
            }, MUTED_TOPIC_UPDATE_DELAY_MS);
            return () => {
                clearTimeout(timer);
            };
        },
    );
    onCleanup(() => {
        set_kept_topic(undefined);
    });
}

// The policy that decides whether a list shows the topic.
export function listed_visibility_policy(
    state: Pick<AppState, "user_topics">,
    channel_id: number,
    topic: string,
): VisibilityPolicy | undefined {
    const kept = kept_topic();
    return kept?.channel_id === channel_id && lower_same(kept.topic, topic)
        ? kept.policy
        : get_topic_visibility_policy(state, channel_id, topic);
}
