// Narrow terms, the operators of Zulip's search bar and narrow URLs,
// such as "channel:", "is:starred" or a free text search. Parsing,
// canonicalization and unparsing follow zulip/zulip's
// web/src/filter.ts and filter_util.ts (Apache-2.0). See
// https://zulip.com/help/search-for-messages and
// https://zulip.com/api/construct-narrow.

export type NarrowCanonicalTerm =
    | {operator: "channel"; operand: number; negated: boolean}
    // Sorted ids of the other participants, or just the current
    // user for a conversation with themselves.
    | {operator: "dm" | "dm-including"; operand: number[]; negated: boolean}
    | {operator: "sender" | "mentions"; operand: number; negated: boolean}
    // A message id.
    | {operator: "id" | "near" | "with"; operand: number; negated: boolean}
    | {
          operator: "topic" | "is" | "has" | "in" | "channels" | "search";
          operand: string;
          negated: boolean;
      }
    // A day, as "2024-01-01", which the view opens at, rather than
    // a filter.
    | {operator: "date"; operand: string; negated: boolean};

export type NarrowOperator = NarrowCanonicalTerm["operator"];

// A term as typed in the search bar, before its operand is resolved
// to ids and checked. The empty operator stands for an empty query.
export type SearchTermSuggestion = {
    operator: NarrowOperator | "";
    operand: string;
    negated: boolean;
};

// What terms need to know about channels and users, to resolve
// names in the search bar and check that ids exist.
export type NarrowTermContext = {
    channel_name: (channel_id: number) => string | undefined;
    channel_id_by_name: (name: string) => number | undefined;
    // The channel that had the name before it was renamed.
    channel_id_by_old_name: (name: string) => number | undefined;
    user_full_name: (user_id: number) => string | undefined;
    // A user's id from their email, or from a full name only one
    // user has.
    user_id_by_email_or_name: (text: string) => number | undefined;
    current_user_id: number;
};

const operators = new Set<string>([
    "channel",
    "channels",
    "topic",
    "dm",
    "dm-including",
    "sender",
    "mentions",
    "is",
    "has",
    "in",
    "near",
    "id",
    "with",
    "date",
    "search",
]);

// Old names that links and muscle memory still use.
const legacy_operators = new Map<string, NarrowOperator>([
    ["stream", "channel"],
    ["streams", "channels"],
    ["subject", "topic"],
    ["pm-with", "dm"],
    ["group-pm-with", "dm-including"],
    ["from", "sender"],
]);

function is_narrow_operator(operator: string): operator is NarrowOperator {
    return operators.has(operator);
}

export function canonicalize_operator(operator: string): NarrowOperator | undefined {
    const lower = operator.toLowerCase();
    return legacy_operators.get(lower) ?? (is_narrow_operator(lower) ? lower : undefined);
}

export const is_operands = [
    "dm",
    "starred",
    "mentioned",
    "alerted",
    "unread",
    "resolved",
    "followed",
    "muted",
] as const;
export const has_operands = ["link", "image", "attachment", "reaction"] as const;
const in_operands = ["home", "all"] as const;
const channels_operands = ["public", "web-public", "archived"] as const;

function is_one_of<T extends string>(values: readonly T[], value: string): value is T {
    return values.some((candidate) => candidate === value);
}

// Operators whose operand is one or more users.
export function is_user_operator(
    operator: string,
): operator is "dm" | "dm-including" | "sender" | "mentions" {
    return (
        operator === "dm" ||
        operator === "dm-including" ||
        operator === "sender" ||
        operator === "mentions"
    );
}

// The search bar's operand encoding: readable, and unambiguous for
// operands with spaces or quotes.
export function encode_search_operand(operand: string): string {
    return operand.replaceAll(/[\s"%+]/g, (c) => (c === " " ? "+" : encodeURIComponent(c)));
}

function robust_url_decode(text: string): string {
    try {
        return decodeURIComponent(text);
    } catch {
        // Decode what can be decoded, and keep the rest.
        return text.replaceAll(/(%[\dA-Fa-f]{2})+/g, (encoded) => {
            try {
                return decodeURIComponent(encoded);
            } catch {
                return encoded;
            }
        });
    }
}

function decode_search_operand(encoded: string, operator: string): string {
    let decoded = encoded.trim().replaceAll('"', "");
    if (!is_user_operator(canonicalize_operator(operator) ?? "")) {
        decoded = decoded.replaceAll("+", " ");
    }
    return robust_url_decode(decoded);
}

// Splits search bar text into terms. Words that are not an operator
// are joined into one free text "search" term, in their position.
export function parse_search_string(text: string): SearchTermSuggestion[] {
    const terms: SearchTermSuggestion[] = [];
    let search_words: string[] = [];

    function add_search_words(): void {
        if (search_words.length > 0) {
            terms.push({operator: "search", operand: search_words.join(" "), negated: false});
            search_words = [];
        }
    }

    // Operands either have no spaces or are in quotes, after an
    // optional operator.
    for (const [token] of text.matchAll(/([^\s:]+:)?("[^"]+"?|\S+)/g)) {
        const colon = token.indexOf(":");
        if (token.startsWith('"') || colon === -1) {
            search_words.push(token);
            continue;
        }
        let operator = token.slice(0, colon);
        let negated = false;
        if (operator.startsWith("-")) {
            negated = true;
            operator = operator.slice(1);
        }
        const canonical = canonicalize_operator(operator);
        if (canonical === undefined) {
            // Not an operator, so a search for the text with its
            // colon, such as a time.
            search_words.push(token);
            continue;
        }
        add_search_words();
        terms.push({
            operator: canonical,
            operand: decode_search_operand(token.slice(colon + 1), operator),
            negated,
        });
    }
    add_search_words();
    return terms;
}

function operand_string(term: NarrowCanonicalTerm): string {
    return Array.isArray(term.operand) ? term.operand.join(",") : String(term.operand);
}

export function term_to_suggestion(term: NarrowCanonicalTerm): SearchTermSuggestion {
    return {operator: term.operator, operand: operand_string(term), negated: term.negated};
}

// Search bar text for terms. A free text term is its text, and an
// operator suggestion leaves the operand out, as "sender:".
export function unparse_search_terms(
    terms: readonly SearchTermSuggestion[],
    is_operator_suggestion = false,
): string {
    return terms
        .map((term) => {
            if (term.operator === "search" || term.operator === "") {
                return term.operand;
            }
            const operand = is_operator_suggestion ? "" : encode_search_operand(term.operand);
            return `${term.negated ? "-" : ""}${term.operator}:${operand}`;
        })
        .join(" ");
}

function resolve_user_id(text: string, context: NarrowTermContext): number | undefined {
    const trimmed = text.trim();
    if (trimmed.toLowerCase() === "me") {
        return context.current_user_id;
    }
    const user_id = /^\d+$/.test(trimmed)
        ? Number(trimmed)
        : context.user_id_by_email_or_name(trimmed);
    return user_id !== undefined && context.user_full_name(user_id) !== undefined
        ? user_id
        : undefined;
}

// The participants other than the current user, or just the current
// user for a conversation with themselves.
export function sorted_other_user_ids(
    user_ids: readonly number[],
    current_user_id: number,
): number[] {
    const others = user_ids.filter((user_id) => user_id !== current_user_id);
    return [...new Set(others.length > 0 ? others : [current_user_id])].toSorted((a, b) => a - b);
}

function message_id_operand(operand: string): number | undefined {
    const id = Number(operand);
    return /^\d+$/.test(operand.trim()) && Number.isSafeInteger(id) ? id : undefined;
}

// The local midnight of a "date" operand, which must be exactly
// "yyyy-mm-dd" and from 1970 to this year, as the web app's
// maybe_get_parsed_iso_8601_date and is_date_valid.
export function parse_date_operand(operand: string): Date | undefined {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(operand);
    if (match === null) {
        return undefined;
    }
    const [year, month, day] = [Number(match[1]), Number(match[2]) - 1, Number(match[3])];
    const date = new Date(year, month, day);
    if (date.getFullYear() !== year || date.getMonth() !== month || date.getDate() !== day) {
        return undefined;
    }
    return year >= 1970 && year <= new Date().getFullYear() ? date : undefined;
}

// The term a typed suggestion stands for, with channel and user
// names resolved to ids, or undefined if it is not a valid term.
export function convert_suggestion_to_term(
    suggestion: SearchTermSuggestion,
    context: NarrowTermContext,
): NarrowCanonicalTerm | undefined {
    const {operand, negated} = suggestion;
    switch (suggestion.operator) {
        case "":
            return undefined;
        case "channel": {
            const channel_id = /^\d+$/.test(operand)
                ? Number(operand)
                : context.channel_id_by_name(operand);
            return channel_id !== undefined && context.channel_name(channel_id) !== undefined
                ? {operator: "channel", operand: channel_id, negated}
                : undefined;
        }
        case "dm":
        case "dm-including": {
            if (operand.trim() === "") {
                return undefined;
            }
            const user_ids = operand.split(",").map((part) => resolve_user_id(part, context));
            if (user_ids.includes(undefined)) {
                return undefined;
            }
            return {
                operator: suggestion.operator,
                operand: sorted_other_user_ids(
                    user_ids.filter((user_id) => user_id !== undefined),
                    context.current_user_id,
                ),
                negated,
            };
        }
        case "sender":
        case "mentions": {
            // mentions:me is is:mentioned.
            if (suggestion.operator === "mentions" && operand.trim().toLowerCase() === "me") {
                return {operator: "is", operand: "mentioned", negated};
            }
            const user_id = resolve_user_id(operand, context);
            return user_id === undefined
                ? undefined
                : {operator: suggestion.operator, operand: user_id, negated};
        }
        case "id":
        case "near":
        case "with": {
            // Negating these has no useful meaning.
            const id = message_id_operand(operand);
            return id === undefined || negated
                ? undefined
                : {operator: suggestion.operator, operand: id, negated};
        }
        case "date":
            // As near:, a negated date has no useful meaning.
            return negated || parse_date_operand(operand) === undefined
                ? undefined
                : {operator: "date", operand, negated};
        case "is": {
            const lower = operand.toLowerCase();
            // is:private was renamed to is:dm.
            const canonical = lower === "private" ? "dm" : lower;
            return is_one_of(is_operands, canonical)
                ? {operator: "is", operand: canonical, negated}
                : undefined;
        }
        case "has": {
            // has:images is has:image.
            const canonical = operand.toLowerCase().replace(/s$/, "");
            return is_one_of(has_operands, canonical)
                ? {operator: "has", operand: canonical, negated}
                : undefined;
        }
        case "in":
        case "channels": {
            const lower = operand.toLowerCase();
            const valid = suggestion.operator === "in" ? in_operands : channels_operands;
            return is_one_of(valid, lower)
                ? {operator: suggestion.operator, operand: lower, negated}
                : undefined;
        }
        case "topic":
            return {operator: "topic", operand, negated};
        case "search":
            // The Mac substitutes curly quotes for straight ones,
            // which would not search for a phrase.
            return {operator: "search", operand: operand.replaceAll(/[“”]/gu, '"'), negated};
    }
    return undefined;
}

// A term's type, such as "is-starred" or "not-channel", for
// comparing narrows and picking titles, as Filter.term_type.
export function term_type(term: SearchTermSuggestion | NarrowCanonicalTerm): string {
    const prefix = term.negated ? "not-" : "";
    const with_operand =
        term.operator === "is" ||
        term.operator === "has" ||
        term.operator === "in" ||
        term.operator === "channels";
    return `${prefix}${term.operator}${with_operand ? `-${term.operand}` : ""}`;
}

const term_type_order = [
    "in",
    "channels-public",
    "channels-archived",
    "not-channels-archived",
    "channels-web-public",
    "channel",
    "topic",
    "dm",
    "dm-including",
    "with",
    "sender",
    "mentions",
    "near",
    "id",
    "is-alerted",
    "is-mentioned",
    "is-dm",
    "not-is-dm",
    "is-starred",
    "is-unread",
    "is-resolved",
    "is-followed",
    "is-muted",
    "has-link",
    "has-image",
    "has-attachment",
    "search",
];

export function sorted_term_types(terms: readonly NarrowCanonicalTerm[]): string[] {
    const level = (type: string): number => {
        const index = term_type_order.indexOf(type);
        return index === -1 ? term_type_order.length : index;
    };
    return terms
        .map((term) => term_type(term))
        .toSorted((a, b) => level(a) - level(b) || (a < b ? -1 : a > b ? 1 : 0));
}

export function same_terms(
    a: readonly NarrowCanonicalTerm[],
    b: readonly NarrowCanonicalTerm[],
): boolean {
    return (
        a.length === b.length &&
        a.every((term, index) => {
            const other = b[index];
            return (
                other !== undefined &&
                term.operator === other.operator &&
                term.negated === other.negated &&
                operand_string(term) === operand_string(other)
            );
        })
    );
}
