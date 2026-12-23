// The notices after a message is sent, as zulip/zulip's
// web/src/compose_notifications.ts (Apache-2.0): that sending it
// followed or unmuted its topic, that it went to a muted topic or
// channel, and that it went outside the current view.

import {sorted_other_user_ids} from "../narrow_terms.ts";
import type {Narrow} from "../narrow_url.ts";
import {can_apply_locally, message_matches_narrow} from "../state/narrow_filter.ts";
import type {AppState, Message, SentMessage} from "../state/types.ts";
import {get_visibility_policy} from "../state/user_topics.ts";
import {lower_same} from "../util.ts";

import type {ComposeRecipient} from "./compose_recipient.ts";

type NoticeState = Pick<
    AppState,
    "channels" | "unsubscribed_channels" | "current_user_id" | "user_topics" | "one_time_notices"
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
// The one-time notice that sending a message moved the app to its
// conversation.
export const jump_to_conversation_notice = "jump_to_conversation_banner";

// The one-time notices that explain why messages fade: in a view of
// one conversation, and in a view of several.
export const fading_notices = {
    conversation: "non_interleaved_view_messages_fading",
    interleaved: "interleaved_view_messages_fading",
} as const;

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

// The conversation a message is sent to, as its narrow, or undefined
// before the user picks a channel.
export function sent_message_conversation(
    to: ComposeRecipient,
    current_user_id: number,
): Narrow | undefined {
    if (to.kind === "dm") {
        return {kind: "dm", user_ids: sorted_other_user_ids(to.user_ids, current_user_id)};
    }
    return to.channel_id === undefined
        ? undefined
        : {kind: "topic", channel_id: to.channel_id, topic: to.topic};
}

function is_same_conversation(conversation: Narrow, narrow: Narrow): boolean {
    if (conversation.kind === "topic" && narrow.kind === "topic") {
        return (
            conversation.channel_id === narrow.channel_id &&
            lower_same(conversation.topic, narrow.topic)
        );
    }
    if (conversation.kind === "dm" && narrow.kind === "dm") {
        return (
            conversation.user_ids.length === narrow.user_ids.length &&
            conversation.user_ids.every((user_id, index) => user_id === narrow.user_ids[index])
        );
    }
    return false;
}

// As Zulip's should_jump_to_sent_message_conversation: whether to
// move to the conversation a message was sent to, as the user's
// web_navigate_to_sent_message setting asks. The move happens unless
// the view is that conversation already. A view that is not a narrow,
// such as Inbox, counts as outside it.
export function should_jump_to_sent_message(
    conversation: Narrow,
    narrow: Narrow | undefined,
    state: Pick<AppState, "user_settings">,
): boolean {
    if (!state.user_settings.web_navigate_to_sent_message) {
        return false;
    }
    return narrow === undefined || !is_same_conversation(conversation, narrow);
}
