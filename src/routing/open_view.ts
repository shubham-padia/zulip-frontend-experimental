// Opens a view from code, as a click on a link to it does.

import {message_hash} from "../message_link.ts";
import type {Narrow} from "../narrow_url.ts";
import {by_channel_topic_list_url, narrow_near_hash, narrow_to_hash} from "../narrow_url.ts";
import {make_narrow_url_context} from "../state/narrow_url_context.ts";
import type {AppState, Message} from "../state/types.ts";

import {is_open_beside_inbox, open_beside_inbox} from "./beside_inbox.ts";

export function open_narrow(state: AppState, narrow: Narrow): void {
    window.location.hash = narrow_to_hash(narrow, make_narrow_url_context(state));
}

// Opens a conversation as the one on screen is: beside the Inbox, if
// that is where it is.
export function open_next_conversation(state: AppState, narrow: Narrow): void {
    if (is_open_beside_inbox()) {
        open_beside_inbox(narrow_to_hash(narrow, make_narrow_url_context(state)));
    } else {
        open_narrow(state, narrow);
    }
}

export function open_narrow_near(state: AppState, narrow: Narrow, message_id: number): void {
    window.location.hash = narrow_near_hash(narrow, message_id, make_narrow_url_context(state));
}

// Opens the message's conversation, near the message.
export function open_message(state: AppState, message: Message): void {
    window.location.hash = message_hash(message, make_narrow_url_context(state));
}

export function open_channel_topic_list(state: AppState, channel_id: number): void {
    window.location.hash = by_channel_topic_list_url(channel_id, make_narrow_url_context(state));
}
