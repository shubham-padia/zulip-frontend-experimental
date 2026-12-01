// Which narrows mark messages as read as the user moves through
// them, as zulip/zulip's web/src/filter.ts (Apache-2.0).

import type {Narrow} from "../narrow_url.ts";

// Whether the narrow shows every message of the conversations it
// shows, so that moving the selection down or reaching the bottom
// marks messages as read, as Zulip's Filter.can_mark_messages_read.
// Searches, and views such as Starred messages, leave messages
// unread.
export function can_mark_messages_read(narrow: Narrow): boolean {
    switch (narrow.kind) {
        case "mentions":
        case "starred":
        case "my_reactions":
            return false;
        case "filter":
            break;
        default:
            return true;
    }
    const terms = narrow.terms.filter((term) => term.operator !== "with");
    if (terms.length !== 1) {
        return false;
    }
    const [term] = terms;
    switch (term?.operator) {
        case "is":
            return (
                term.operand === "dm" ||
                (!term.negated && term.operand === "resolved") ||
                (term.negated && term.operand === "muted")
            );
        case "in":
            return !term.negated && (term.operand === "home" || term.operand === "all");
        case "channels":
            return term.negated && term.operand === "archived";
    }
    return false;
}
