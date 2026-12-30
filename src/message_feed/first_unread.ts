// Where a narrow opens, as zulip/zulip's web/src/narrow_state.ts
// get_first_unread_info, message_view.ts and filter.ts (Apache-2.0).

import type {NarrowCanonicalTerm} from "../narrow_terms.ts";
import type {Narrow} from "../narrow_url.ts";
import {pm_lookup_key_from_user_ids} from "../people.ts";
import {narrow_anchor_date} from "../state/date_anchor.ts";
import {
    can_apply_locally,
    message_matches_narrow,
    place_matches_narrow,
} from "../state/narrow_filter.ts";
import type {AppState} from "../state/types.ts";
import {unread_place} from "../state/unread.ts";
import {is_topic_muted} from "../state/user_topics.ts";

import {narrow_can_mark_messages_read} from "./read_policy.ts";

type UnreadState = Pick<
    AppState,
    | "channels"
    | "unsubscribed_channels"
    | "archived_channels"
    | "current_user_id"
    | "user_topics"
    | "messages"
    | "unread_message_ids"
    | "unread_channel_messages"
    | "unread_direct_messages"
    | "unread_mention_ids"
    | "unread_topic_counts"
    | "unread_direct_message_counts"
>;

// Of the "is:" terms, without the negated ones.
function is_operands(terms: readonly NarrowCanonicalTerm[]): string[] {
    return terms
        .filter((term) => term.operator === "is" && !term.negated)
        .map((term) => String(term.operand));
}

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
                (is_operands(narrow.terms).length > 0 &&
                    !is_operands(narrow.terms).includes("starred"))
            );
    }
    return true;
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
        is_topic_muted(state, place.stream_id, place.topic)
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

// Whether a conversation or channel has unread messages, by the counts
// the state keeps, so that opening one without any does not go through
// all the unread messages of other ones.
function may_have_unread(state: UnreadState, narrow: Narrow): boolean {
    switch (narrow.kind) {
        case "topic":
            return (
                (state.unread_topic_counts[narrow.channel_id]?.[narrow.topic.toLowerCase()] ?? 0) >
                0
            );
        case "channel":
            return Object.values(state.unread_topic_counts[narrow.channel_id] ?? {}).some(
                (count) => count > 0,
            );
        case "dm":
            return (
                (state.unread_direct_message_counts[
                    pm_lookup_key_from_user_ids(narrow.user_ids, state.current_user_id)
                ] ?? 0) > 0
            );
    }
    return true;
}

// The narrow's unread messages, oldest first, also those that are not
// loaded. None for a narrow the client cannot apply.
export function* unread_ids_in_narrow(state: UnreadState, narrow: Narrow): Generator<number> {
    const unread_ids =
        narrow.kind === "mentions" ? state.unread_mention_ids : state.unread_message_ids;
    // An object's integer keys come in ascending order.
    for (const key of Object.keys(unread_ids)) {
        const message_id = Number(key);
        if (may_be_first_unread(state, narrow, message_id)) {
            yield message_id;
        }
    }
}

// The message a narrow opens at, selected: its first unread one, or
// undefined for its newest one. Narrows the client cannot apply,
// such as searches, open at their newest message.
export function first_unread_message_id(state: UnreadState, narrow: Narrow): number | undefined {
    if (
        !opens_at_first_unread(narrow) ||
        !can_apply_locally(narrow) ||
        !may_have_unread(state, narrow)
    ) {
        return undefined;
    }
    // This does not check the others.
    const [first_id] = unread_ids_in_narrow(state, narrow);
    return first_id;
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
