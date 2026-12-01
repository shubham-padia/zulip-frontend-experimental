// Replying to a message, as zulip/zulip's web/src/compose_reply.ts
// respond_to_message (Apache-2.0).

import {sorted_other_user_ids} from "../narrow_url.ts";
import type {Message} from "../state/types.ts";

import type {ComposeStartOptions} from "./compose_state.ts";

// How the compose box opens to reply to a message: to its
// conversation, or, for the R key ("personal"), to a direct message
// to its sender.
export function reply_options(
    message: Message,
    reply_type: "conversation" | "personal",
    current_user_id: number,
): ComposeStartOptions {
    if (reply_type === "personal") {
        return {message_type: "dm", trigger: "message_reply", user_ids: [message.sender_id]};
    }
    if (message.type === "private") {
        return {
            message_type: "dm",
            trigger: "message_reply",
            user_ids: sorted_other_user_ids(message.recipient_ids, current_user_id),
        };
    }
    return {
        message_type: "channel",
        trigger: "message_reply",
        channel_id: message.stream_id,
        topic: message.topic,
    };
}
