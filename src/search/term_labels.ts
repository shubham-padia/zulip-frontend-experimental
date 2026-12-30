// How the search names a filter, such as "channel:design".

import {$t} from "../i18n.ts";
import type {NarrowCanonicalTerm} from "../narrow_terms.ts";

import type {DatePillName} from "./date_suggestions.ts";
import {date_pill_name} from "./date_suggestions.ts";

const date_pill_names: Record<DatePillName, () => string> = {
    today: () => $t({defaultMessage: "today"}),
    yesterday: () => $t({defaultMessage: "yesterday"}),
    a_week_ago: () => $t({defaultMessage: "a week ago"}),
    a_month_ago: () => $t({defaultMessage: "a month ago"}),
};

// What a pill or a suggestion shows for a term: the operator, and the
// operand by name.
export function term_operand_label(
    term: NarrowCanonicalTerm,
    names: {channel: (id: number) => string; empty_topic: string},
): string {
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
