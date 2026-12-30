// Going to the next conversation with unread messages, with the n and
// p keys or the feed's button, as zulip/zulip's
// web/src/message_view.ts (Apache-2.0).

import {compose_controller} from "../compose/compose_state.ts";
import {$t} from "../i18n.ts";
import {load_collapsed_sections} from "../left_sidebar/collapsed_sections.ts";
import type {Narrow} from "../narrow_url.ts";
import {open_next_conversation} from "../routing/open_view.ts";
import type {AppState} from "../state/types.ts";

import {hotkey_feedback} from "./hotkey_feedback.ts";
import {get_next_topic, next_unread_direct_message} from "./next_unread.ts";

// The first unread message of topics the user left while they still
// had unread messages, as Zulip's topics_kept_unread_by_user.
const kept_unread_by_state = new WeakMap<AppState, Set<number>>();

function kept_unread(state: AppState): Set<number> {
    let message_ids = kept_unread_by_state.get(state);
    if (message_ids === undefined) {
        message_ids = new Set();
        kept_unread_by_state.set(state, message_ids);
    }
    return message_ids;
}

function show_done_feedback(state: AppState, text: string): void {
    hotkey_feedback(state).show({kind: "done", title: $t({defaultMessage: "You're done!"}), text});
}

export function go_to_next_unread_topic(
    state: AppState,
    narrow: Narrow | undefined,
    options: {only_followed_topics: boolean},
): void {
    const next = get_next_topic(state, narrow, kept_unread(state), {
        ...options,
        collapsed_sections: load_collapsed_sections(),
    });
    if (next === undefined) {
        show_done_feedback(
            state,
            options.only_followed_topics
                ? $t({defaultMessage: "You have no unread messages in followed topics."})
                : $t({defaultMessage: "You have no more unread topics."}),
        );
        return;
    }
    open_next_conversation(state, {kind: "topic", channel_id: next.channel_id, topic: next.topic});
}

export function go_to_next_unread_direct_message(
    state: AppState,
    narrow: Narrow | undefined,
): void {
    const user_ids = next_unread_direct_message(state, narrow);
    if (user_ids === undefined) {
        show_done_feedback(state, $t({defaultMessage: "You have no more unread direct messages."}));
        return;
    }
    // As Zulip's force_close: going through unread conversations does
    // not open the compose box.
    compose_controller(state).close_on_next_narrow();
    open_next_conversation(state, {kind: "dm", user_ids});
}
