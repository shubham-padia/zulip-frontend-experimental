// How the search names a filter, such as "channel:design".

import {$t} from "../i18n.ts";
import type {NarrowCanonicalTerm} from "../narrow_terms.ts";
import {unparse_search_terms} from "../narrow_terms.ts";
import {find_channel} from "../state/channel_info.ts";
import type {AppState} from "../state/types.ts";
import {get_final_topic_display_name} from "../topics.ts";

import type {DatePillName} from "./date_suggestions.ts";
import {date_pill_name} from "./date_suggestions.ts";
import type {SuggestedFilter} from "./suggestion_descriptions.ts";

const date_pill_names: Record<DatePillName, () => string> = {
    today: () => $t({defaultMessage: "today"}),
    yesterday: () => $t({defaultMessage: "yesterday"}),
    a_week_ago: () => $t({defaultMessage: "a week ago"}),
    a_month_ago: () => $t({defaultMessage: "a month ago"}),
};

// The people of a filter by people, such as sender:.
export function term_user_ids(
    term: NarrowCanonicalTerm | undefined,
): readonly number[] | undefined {
    switch (term?.operator) {
        case "dm":
        case "dm-including":
            return term.operand;
        case "sender":
        case "mentions":
            return [term.operand];
    }
    return undefined;
}

type Names = {
    channel: (id: number) => string;
    person: (id: number) => string;
    empty_topic: string;
};

// The operand of a term, by name.
export function term_operand_label(term: NarrowCanonicalTerm, names: Names): string {
    switch (term.operator) {
        case "channel":
            return names.channel(term.operand);
        case "dm":
        case "dm-including":
            return term.operand.map((user_id) => names.person(user_id)).join(", ");
        case "sender":
        case "mentions":
            return names.person(term.operand);
        case "topic":
            return term.operand === "" ? names.empty_topic : term.operand;
        case "date": {
            const name = date_pill_name(term.operand);
            return name === undefined ? term.operand : date_pill_names[name]();
        }
    }
    return String(term.operand);
}

// Names channels and people as the user sees them.
export function display_names(state: AppState): Names {
    return {
        channel: (id) => find_channel(state, id)?.name ?? $t({defaultMessage: "Unknown channel"}),
        person: (id) => state.users[id]?.full_name ?? $t({defaultMessage: "Unknown user"}),
        empty_topic: get_final_topic_display_name("", state.realm),
    };
}

// The filters as the user would type them, with names for ids.
export function filters_text(filters: readonly SuggestedFilter[], names: Names): string {
    return filters
        .map(({term, operator, operand, negated}) =>
            term === undefined
                ? unparse_search_terms([{operator, operand, negated}])
                : `${negated ? "-" : ""}${term.operator}:${term_operand_label(term, names)}`,
        )
        .join(" ");
}

// A term as text, such as "channel: design".
export function search_term_text(term: NarrowCanonicalTerm, state: AppState): string {
    const operand = term_operand_label(term, display_names(state));
    return `${term.negated ? "-" : ""}${term.operator}: ${operand}`;
}
