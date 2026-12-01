// Where a narrow with a "date" term opens: at its first message on
// or after that day, as the web app's message_view.ts and
// message_fetch.ts (Apache-2.0). The term picks the message to open
// at, not the messages, so the server takes it as the fetch's anchor.

import {DATE_ANCHOR_FEATURE_LEVEL} from "../api/messages.ts";
import {parse_date_operand} from "../narrow_terms.ts";
import type {Narrow} from "../narrow_url.ts";
import {loaded_message_at} from "../popovers/scroll_to_time_data.ts";

import {narrow_key} from "./narrow_key.ts";
import type {AppState} from "./types.ts";

type DateAnchorState = Pick<AppState, "realm" | "narrows" | "messages">;

// The local midnight of the narrow's day. Undefined without a date
// term, or for a server too old to find the message, where the
// narrow opens at its newest messages.
export function narrow_anchor_date(
    narrow: Narrow,
    state: Pick<AppState, "realm">,
): Date | undefined {
    if (narrow.kind !== "filter" || state.realm.zulip_feature_level < DATE_ANCHOR_FEATURE_LEVEL) {
        return undefined;
    }
    const term = narrow.terms.find((term) => term.operator === "date");
    return term === undefined ? undefined : parse_date_operand(term.operand);
}

// The loaded message the narrow opens at for its day. Undefined when
// the loaded messages may not have it.
export function loaded_date_anchor_message_id(
    narrow: Narrow,
    date: Date,
    state: DateAnchorState,
): number | undefined {
    const narrow_messages = state.narrows[narrow_key(narrow)];
    if (narrow_messages === undefined) {
        return undefined;
    }
    const messages = narrow_messages.message_ids.flatMap((id) => {
        const message = state.messages[id];
        return message === undefined || message.is_local_echo ? [] : [message];
    });
    return loaded_message_at(messages, narrow_messages, date.getTime() / 1000);
}
