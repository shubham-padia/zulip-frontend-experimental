import type {Narrow} from "../narrow_url.ts";
import {find_channel} from "../state/channel_info.ts";
import {narrow_key} from "../state/narrow_key.ts";
import type {AppState} from "../state/types.ts";

export type ConversationStart = {
    // The conversation's first message, or the first that the user can
    // see.
    message_id: number;
    kind: "topic" | "direct_message" | "first_visible";
};

// Where the conversation that a feed shows begins. Undefined while
// older messages may be left to load, and for feeds of several
// conversations.
export function conversation_start(
    state: Pick<AppState, "narrows" | "channels" | "unsubscribed_channels" | "archived_channels">,
    narrow: Narrow,
): ConversationStart | undefined {
    if (narrow.kind !== "topic" && narrow.kind !== "dm") {
        return undefined;
    }
    const narrow_messages = state.narrows[narrow_key(narrow)];
    const message_id = narrow_messages?.message_ids[0];
    if (narrow_messages?.found_oldest !== true || message_id === undefined) {
        return undefined;
    }
    // The organization's plan, or a channel that hides its history from
    // new subscribers, may keep earlier messages from the user.
    if (
        narrow_messages.history_limited === true ||
        (narrow.kind === "topic" &&
            find_channel(state, narrow.channel_id)?.history_public_to_subscribers !== true)
    ) {
        return {message_id, kind: "first_visible"};
    }
    return {message_id, kind: narrow.kind === "topic" ? "topic" : "direct_message"};
}
