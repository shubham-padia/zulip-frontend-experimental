// Whether most of the messages the app loaded are muted, which slows
// it down for nothing, as zulip/zulip's
// navbar_alerts.check_and_show_muted_messages_banner (Apache-2.0).

import {DAY_MS} from "../dates.ts";
import {is_user_muted} from "../muted_users.ts";
import type {AppState} from "../state/types.ts";
import {is_topic_visible_in_home} from "../state/user_topics.ts";

const DISMISSAL_MS = 90 * DAY_MS;

// Few messages do not slow the app down, however many are muted.
const MIN_MUTED_MESSAGES = 5000;
const MIN_PERCENT_MUTED = 75;

// The percentage to warn about, or undefined for no warning.
export function find_percent_muted(
    state: AppState,
    now_ms: number,
    dismissed_at: number | undefined,
): number | undefined {
    if (dismissed_at !== undefined && now_ms - dismissed_at <= DISMISSAL_MS) {
        return undefined;
    }
    let num_messages = 0;
    let num_muted = 0;
    // Many messages share a topic.
    const visible_topics = new Map<string, boolean>();
    for (const message of Object.values(state.messages)) {
        let is_visible = true;
        if (message.type === "stream") {
            if (state.channels[message.stream_id] === undefined) {
                continue;
            }
            const key = `${message.stream_id}:${message.topic}`;
            is_visible =
                visible_topics.get(key) ??
                is_topic_visible_in_home(state, message.stream_id, message.topic);
            visible_topics.set(key, is_visible);
        }
        num_messages += 1;
        if (!is_visible || is_user_muted(state, message.sender_id)) {
            num_muted += 1;
        }
    }
    const percent = (num_muted / num_messages) * 100;
    return num_muted >= MIN_MUTED_MESSAGES && percent > MIN_PERCENT_MUTED
        ? Math.trunc(percent)
        : undefined;
}
