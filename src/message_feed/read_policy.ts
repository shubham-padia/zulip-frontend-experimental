// Whether a message feed marks messages as read as the user scrolls
// through them, as zulip/zulip's web/src/message_list.ts
// can_mark_messages_read and filter.ts (Apache-2.0). See
// https://zulip.com/help/marking-messages-as-read.

import type {NarrowCanonicalTerm} from "../narrow_terms.ts";
import type {Narrow} from "../narrow_url.ts";
import type {AppState, MarkReadOnScrollPolicy} from "../state/types.ts";
import {direct_message_key} from "../state/unread.ts";

// As the web app's Filter.term_type: the operator, with the operand
// for the operators whose operand names a kind of message, such as
// "is-dm", and "not-" for a negated term.
function term_type(term: NarrowCanonicalTerm): string {
    const kind = ["is", "has", "in", "channels"].includes(term.operator)
        ? `${term.operator}-${String(term.operand)}`
        : term.operator;
    return term.negated ? `not-${kind}` : kind;
}

function term_types_key(terms: NarrowCanonicalTerm[]): string {
    return terms
        .map((term) => term_type(term))
        .toSorted()
        .join(",");
}

// The search views, beyond the channel, topic and direct message
// views, that show every message of their conversations, as the web
// app's single_term_type_returns_all_messages_of_conversation.
const terms_showing_whole_conversations = new Set([
    "is-dm",
    "not-is-dm",
    "is-resolved",
    "in-home",
    "not-is-muted",
    "in-all",
    "not-channels-archived",
]);

// Whether the narrow shows one conversation: a topic or a direct
// message conversation.
export function is_conversation_view(narrow: Narrow): boolean {
    return narrow.kind === "topic" || narrow.kind === "dm";
}

// Whether scrolling through the narrow can mark messages as read at
// all, whatever the setting says, as the web app's
// Filter.can_mark_messages_read. A view opened at a message
// ("near:") can only if it is a conversation view. Search views,
// including Mentions, Starred messages and Reactions, cannot, so that
// a search does not read the messages it finds.
export function narrow_can_mark_messages_read(narrow: Narrow, at_message: boolean): boolean {
    if (is_conversation_view(narrow)) {
        return true;
    }
    if (at_message) {
        return false;
    }
    if (narrow.kind === "combined_feed" || narrow.kind === "channel") {
        return true;
    }
    return (
        narrow.kind === "filter" &&
        terms_showing_whole_conversations.has(term_types_key(narrow.terms))
    );
}

// Why a feed does not mark messages as read, which its banner
// explains: the setting is "never", the setting is "only in
// conversation views" and this is not one, or the view itself does
// not, such as a search or after the user marked messages as unread.
export type NotMarkingReason = "setting_never" | "not_conversation_view" | "view";

// Undefined when the feed marks messages as read.
export function not_marking_reason(options: {
    narrow: Narrow;
    at_message: boolean;
    policy: MarkReadOnScrollPolicy;
    reading_prevented: boolean;
}): NotMarkingReason | undefined {
    if (options.policy === "never") {
        return "setting_never";
    }
    if (options.policy === "conversation_only" && !is_conversation_view(options.narrow)) {
        return "not_conversation_view";
    }
    if (
        options.reading_prevented ||
        !narrow_can_mark_messages_read(options.narrow, options.at_message)
    ) {
        return "view";
    }
    return undefined;
}

// The oldest unread message of a conversation view, as the web app's
// narrow_state.get_first_unread_info, from the unread state, which
// knows messages the client has not loaded.
export function first_unread_message_id(
    narrow: Narrow,
    state: Pick<AppState, "current_user_id" | "unread_channel_messages" | "unread_direct_messages">,
): number | undefined {
    let first: number | undefined;
    const consider = (message_key: string): void => {
        const message_id = Number(message_key);
        if (first === undefined || message_id < first) {
            first = message_id;
        }
    };
    if (narrow.kind === "topic") {
        const topic = narrow.topic.toLowerCase();
        for (const [message_key, place] of Object.entries(state.unread_channel_messages)) {
            if (place.stream_id === narrow.channel_id && place.topic.toLowerCase() === topic) {
                consider(message_key);
            }
        }
    } else if (narrow.kind === "dm") {
        const key = direct_message_key(narrow.user_ids, state.current_user_id);
        for (const [message_key, conversation] of Object.entries(state.unread_direct_messages)) {
            if (conversation === key) {
                consider(message_key);
            }
        }
    }
    return first;
}
