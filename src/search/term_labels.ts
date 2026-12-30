// How the search names a filter, such as "channel:design".

import {$t, intl} from "../i18n.ts";
import type {NarrowCanonicalTerm} from "../narrow_terms.ts";
import {find_channel} from "../state/channel_info.ts";
import type {AppState} from "../state/types.ts";
import {get_final_topic_display_name} from "../topics.ts";

import type {DatePillName} from "./date_suggestions.ts";
import {date_pill_name} from "./date_suggestions.ts";

const date_pill_names: Record<DatePillName, () => string> = {
    today: () => $t({defaultMessage: "today"}),
    yesterday: () => $t({defaultMessage: "yesterday"}),
    a_week_ago: () => $t({defaultMessage: "a week ago"}),
    a_month_ago: () => $t({defaultMessage: "a month ago"}),
};

type TermNames = {channel: (id: number) => string; empty_topic: string};

export function term_names(state: AppState): TermNames {
    return {
        channel: (id) => find_channel(state, id)?.name ?? $t({defaultMessage: "Unknown channel"}),
        empty_topic: get_final_topic_display_name("", state.realm),
    };
}

// The people of a term about people.
export function term_user_ids(term: NarrowCanonicalTerm): readonly number[] | undefined {
    switch (term.operator) {
        case "dm":
        case "dm-including":
            return term.operand;
        case "sender":
        case "mentions":
            return [term.operand];
    }
    return undefined;
}

// What a pill or a suggestion shows for a term: the operator, and the
// operand by name.
export function term_operand_label(term: NarrowCanonicalTerm, names: TermNames): string {
    switch (term.operator) {
        case "channel":
            return names.channel(term.operand);
        case "topic":
            return term.operand === "" ? names.empty_topic : term.operand;
        case "date": {
            const name = date_pill_name(term.operand);
            return name === undefined ? term.operand : date_pill_names[name]();
        }
    }
    return String(term.operand);
}

// A term as text, such as "channel: design".
export function search_term_text(term: NarrowCanonicalTerm, state: AppState): string {
    const user_ids = term_user_ids(term);
    const operand =
        user_ids === undefined
            ? term_operand_label(term, term_names(state))
            : intl.formatList(
                  user_ids.map(
                      (user_id) =>
                          state.users[user_id]?.full_name ?? $t({defaultMessage: "Unknown user"}),
                  ),
              );
    return `${term.negated ? "-" : ""}${term.operator}: ${operand}`;
}
