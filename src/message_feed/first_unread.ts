// Where a narrow opens, as zulip/zulip's web/src/narrow_state.ts
// get_first_unread_info, message_view.ts and filter.ts (Apache-2.0).

import type {Narrow} from "../narrow_url.ts";
import {narrow_anchor_date} from "../state/date_anchor.ts";
import type {MessagePlace} from "../state/narrow_filter.ts";
import {
    can_apply_locally,
    message_matches_narrow,
    place_matches_narrow,
} from "../state/narrow_filter.ts";
import type {AppState} from "../state/types.ts";
import {get_visibility_policy} from "../state/user_topics.ts";

import {narrow_can_mark_messages_read} from "./read_policy.ts";

type UnreadState = Pick<
    AppState,
    | "channels"
    | "current_user_id"
    | "user_topics"
    | "messages"
    | "unread_message_ids"
    | "unread_channel_messages"
    | "unread_direct_messages"
    | "unread_mention_ids"
>;

// Whether the narrow opens at its first unread message rather than
// at its newest one, as Zulip's
// Filter.allow_use_first_unread_when_narrowing.
function opens_at_first_unread(narrow: Narrow): boolean {
    switch (narrow.kind) {
        case "starred":
        case "my_reactions":
            return false;
        case "filter":
            return (
                narrow_can_mark_messages_read(narrow, false) ||
                (narrow.terms.some((term) => term.operator === "is") &&
                    narrow.terms.every(
                        (term) => !(term.operator === "is" && term.operand === "starred"),
                    ))
            );
    }
    return true;
}

// Where an unread message is, from the unread state, which knows
// messages that are not loaded.
function unread_place(state: UnreadState, message_id: number): MessagePlace | undefined {
    const channel = state.unread_channel_messages[message_id];
    if (channel !== undefined) {
        return {type: "stream", stream_id: channel.stream_id, topic: channel.topic};
    }
    const conversation = state.unread_direct_messages[message_id];
    if (conversation === undefined) {
        return undefined;
    }
    return {
        type: "private",
        recipient_ids: [...conversation.split(",").map(Number), state.current_user_id],
    };
}

function may_be_first_unread(state: UnreadState, narrow: Narrow, message_id: number): boolean {
    if (narrow.kind === "mentions") {
        return true;
    }
    const place = unread_place(state, message_id);
    // As Zulip's unread.get_msg_ids_for_stream, a channel opens past
    // the unread messages of its muted topics.
    if (
        narrow.kind === "channel" &&
        place?.type === "stream" &&
        get_visibility_policy(state, place.stream_id, place.topic) === "muted"
    ) {
        return false;
    }
    const message = state.messages[message_id];
    if (message !== undefined) {
        return message_matches_narrow(message, narrow, state);
    }
    // Zulip's first_valid_id_from counts a message that is not
    // loaded; its place is enough to tell for most narrows.
    return place !== undefined && place_matches_narrow(place, narrow, state);
}

// The message a narrow opens at, selected: its first unread one, or
// undefined for its newest one. Narrows the client cannot apply,
// such as searches, open at their newest message.
export function first_unread_message_id(state: UnreadState, narrow: Narrow): number | undefined {
    if (!opens_at_first_unread(narrow) || !can_apply_locally(narrow)) {
        return undefined;
    }
    const unread_ids =
        narrow.kind === "mentions" ? state.unread_mention_ids : state.unread_message_ids;
    // An object's integer keys come in ascending order, so the
    // first that matches is the oldest, and the rest need no check.
    for (const key of Object.keys(unread_ids)) {
        const message_id = Number(key);
        if (may_be_first_unread(state, narrow, message_id)) {
            return message_id;
        }
    }
    return undefined;
}

// The message a feed opens at, selected: the one a link names, or
// else the first unread one, as the web app's first_unread anchor. A
// "date" narrow opens at its day instead, and with neither, a feed
// opens at its newest message.
export function opening_message_id(
    state: AppState,
    narrow: Narrow,
    linked_message_id: number | undefined,
): number | undefined {
    return (
        linked_message_id ??
        (narrow_anchor_date(narrow, state) === undefined
            ? first_unread_message_id(state, narrow)
            : undefined)
    );
}
