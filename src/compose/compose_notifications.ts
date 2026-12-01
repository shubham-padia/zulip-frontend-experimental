// The notices after a message is sent, as zulip/zulip's
// web/src/compose_notifications.ts (Apache-2.0): that sending it
// followed or unmuted its topic, that it went to a muted topic or
// channel, and that it went outside the current view.

import type {Narrow} from "../narrow_url.ts";
import {can_apply_locally, message_matches_narrow} from "../state/narrow_filter.ts";
import type {AppState, Message, SentMessage} from "../state/types.ts";
import {get_visibility_policy} from "../state/user_topics.ts";

type NoticeState = Pick<
    AppState,
    "channels" | "current_user_id" | "user_topics" | "one_time_notices"
>;

export type SentNotice =
    | {
          kind: "automatic_new_visibility_policy";
          followed: boolean;
          message_id: number;
          channel_id: number;
          topic: string;
      }
    | {kind: "unmute"; muted_narrow: MutedNarrow; channel_id: number; topic: string};

export type MutedNarrow = "channel" | "topic";

// The one-time notice that sending a message followed or unmuted
// its topic.
export const visibility_policy_notice = "visibility_policy_banner";

// As Zulip's get_muted_narrow: whether new messages in the topic
// stay hidden, for a muted topic or a muted channel.
export function get_muted_narrow(
    channel_id: number,
    topic: string,
    state: Pick<AppState, "channels" | "user_topics">,
): MutedNarrow | undefined {
    const policy = get_visibility_policy(state, channel_id, topic);
    if (state.channels[channel_id]?.is_muted === true && policy === undefined) {
        return "channel";
    }
    if (policy === "muted") {
        return "topic";
    }
    return undefined;
}

// As Zulip's compose.send_message_success, for a channel message.
export function notice_after_send(
    sent: SentMessage,
    channel_id: number,
    topic: string,
    state: NoticeState,
): SentNotice | undefined {
    if (sent.automatic_new_visibility_policy !== undefined) {
        // The topic is followed or unmuted now, so there is nothing
        // to unmute.
        if (state.one_time_notices[visibility_policy_notice] !== true) {
            return undefined;
        }
        return {
            kind: "automatic_new_visibility_policy",
            followed: sent.automatic_new_visibility_policy === "followed",
            message_id: sent.message_id,
            channel_id,
            topic,
        };
    }
    const muted_narrow = get_muted_narrow(channel_id, topic, state);
    return muted_narrow === undefined
        ? undefined
        : {kind: "unmute", muted_narrow, channel_id, topic};
}

// As Zulip's should_show_narrow_to_recipient_banner: whether a sent
// message is missing from the view the user sent it from. Only the
// server can tell for a search, so it does not count.
export function is_outside_narrow(message: Message, narrow: Narrow, state: NoticeState): boolean {
    return can_apply_locally(narrow) && !message_matches_narrow(message, narrow, state);
}
