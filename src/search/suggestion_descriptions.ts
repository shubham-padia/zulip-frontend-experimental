// What the suggestions of a search say they search for, as
// zulip/zulip's web/src/filter.ts describes them (Apache-2.0).

import {$t, intl} from "../i18n.ts";
import type {NarrowCanonicalTerm, NarrowTermContext} from "../narrow_terms.ts";
import {
    convert_suggestion_to_term,
    parse_date_operand,
    parse_search_string,
    unparse_search_terms,
} from "../narrow_terms.ts";

import {phrase_match} from "./search_suggestions.ts";

// A description and its negated form, such as "Starred messages"
// and "Exclude starred messages", as the web app's
// search_description_as_html words them.
type Phrases = [() => string, () => string];

const is_descriptions: Record<string, Phrases> = {
    dm: [
        () => $t({defaultMessage: "Direct messages"}),
        () => $t({defaultMessage: "Exclude direct messages"}),
    ],
    starred: [
        () => $t({defaultMessage: "Starred messages"}),
        () => $t({defaultMessage: "Exclude starred messages"}),
    ],
    mentioned: [
        () => $t({defaultMessage: "Messages that mention you"}),
        () => $t({defaultMessage: "Exclude messages that mention you"}),
    ],
    alerted: [
        () => $t({defaultMessage: "Alerted messages"}),
        () => $t({defaultMessage: "Exclude alerted messages"}),
    ],
    unread: [
        () => $t({defaultMessage: "Unread messages"}),
        () => $t({defaultMessage: "Exclude unread messages"}),
    ],
    resolved: [
        () => $t({defaultMessage: "Resolved topics"}),
        () => $t({defaultMessage: "Unresolved topics"}),
    ],
    followed: [
        () => $t({defaultMessage: "Followed topics"}),
        () => $t({defaultMessage: "Exclude followed topics"}),
    ],
    muted: [
        () => $t({defaultMessage: "Muted messages"}),
        () => $t({defaultMessage: "Exclude muted messages"}),
    ],
};

const has_descriptions: Record<string, Phrases> = {
    link: [
        () => $t({defaultMessage: "Messages with links"}),
        () => $t({defaultMessage: "Exclude messages with links"}),
    ],
    image: [
        () => $t({defaultMessage: "Messages with images"}),
        () => $t({defaultMessage: "Exclude messages with images"}),
    ],
    attachment: [
        () => $t({defaultMessage: "Messages with attachments"}),
        () => $t({defaultMessage: "Exclude messages with attachments"}),
    ],
    reaction: [
        () => $t({defaultMessage: "Messages with reactions"}),
        () => $t({defaultMessage: "Exclude messages with reactions"}),
    ],
};

const channels_descriptions: Record<string, Phrases> = {
    public: [
        () => $t({defaultMessage: "All public channels"}),
        () => $t({defaultMessage: "Exclude all public channels"}),
    ],
    "web-public": [
        () => $t({defaultMessage: "All web-public channels"}),
        () => $t({defaultMessage: "Exclude all web-public channels"}),
    ],
    archived: [
        () => $t({defaultMessage: "Archived channels"}),
        () => $t({defaultMessage: "Exclude archived channels"}),
    ],
};

const visible_public_channels: Phrases = [
    () => $t({defaultMessage: "All public channels that you can view"}),
    () => $t({defaultMessage: "Exclude all public channels that you can view"}),
];

const unknown_operator = (): string => $t({defaultMessage: "Unknown operator"});

const operator_descriptions: Record<string, Phrases> = {
    channel: [
        () => $t({defaultMessage: "Messages in a specific channel"}),
        () => $t({defaultMessage: "Exclude messages in a specific channel"}),
    ],
    channels: [
        () => $t({defaultMessage: "Channel type"}),
        () => $t({defaultMessage: "Exclude channel type"}),
    ],
    topic: [() => $t({defaultMessage: "Topic"}), () => $t({defaultMessage: "Exclude topic"})],
    dm: [
        () => $t({defaultMessage: "Direct messages with"}),
        () => $t({defaultMessage: "Exclude direct messages with"}),
    ],
    "dm-including": [
        () => $t({defaultMessage: "Direct messages including"}),
        () => $t({defaultMessage: "Exclude direct messages including"}),
    ],
    sender: [() => $t({defaultMessage: "Sent by"}), () => $t({defaultMessage: "Exclude sent by"})],
    mentions: [
        () => $t({defaultMessage: "Messages mentioning"}),
        () => $t({defaultMessage: "Exclude messages mentioning"}),
    ],
    in: [
        () => $t({defaultMessage: "Messages in"}),
        () => $t({defaultMessage: "Exclude messages in"}),
    ],
    near: [
        () => $t({defaultMessage: "Messages around"}),
        () => $t({defaultMessage: "Exclude messages around"}),
    ],
    id: [
        () => $t({defaultMessage: "Message ID"}),
        () => $t({defaultMessage: "Exclude message ID"}),
    ],
    date: [
        () => $t({defaultMessage: "Messages sent around a specific date"}),
        () => $t({defaultMessage: "Exclude messages sent around a specific date"}),
    ],
    // As in Zulip, which means it only for links to topics.
    with: [unknown_operator, unknown_operator],
};

function phrase(phrases: Phrases | undefined, negated: boolean): string | undefined {
    return phrases?.[negated ? 1 : 0]();
}

// What matters, for how a suggestion shows, of the text it completes.
export type TypedText = {
    has_operator: boolean;
    // Whether the user is still typing the topic: operator, such as
    // "to" or "-topi", as the web app's is_typing_topic_operator.
    ends_in_topic_operator: boolean;
};

export function read_typed_text(text: string): TypedText {
    const last = parse_search_string(text).at(-1);
    return {
        has_operator: text.includes(":"),
        ends_in_topic_operator:
            last?.operator === "search" && phrase_match(last.operand.replace(/^-/, ""), "topic"),
    };
}

// What a suggestion of one term says it searches for. A channel and
// a topic are shown by name, as the rest of the app shows them.
export type SuggestionDescription =
    | {kind: "text"; text: string}
    | {kind: "channel"; channel_id: number; negated: boolean}
    | {kind: "topic"; topic: string; negated: boolean};

function text_description(text: string | undefined): SuggestionDescription | undefined {
    return text === undefined ? undefined : {kind: "text", text};
}

// What a one-term suggestion searches for, as the web app's
// search_description_as_html, such as "Starred messages". The web
// app leaves it out for a suggestion of several pills, and for a
// person, who shows by name and avatar.
export function describe_suggestion(
    search_string: string,
    context: NarrowTermContext,
    typed: TypedText,
    // Guests and spectators see only some of the public channels.
    sees_all_public_channels: boolean,
): SuggestionDescription | undefined {
    const terms = parse_search_string(search_string);
    const [only] = terms;
    if (terms.length !== 1 || only === undefined) {
        return undefined;
    }
    if (only.operator === "search") {
        return {
            kind: "text",
            text: $t({defaultMessage: "Search for {query}"}, {query: only.operand}),
        };
    }
    // An operator to fill in, such as "sender:". Once it is typed out,
    // "topic:" is the general chat.
    if (
        only.operand === "" &&
        only.operator !== "" &&
        !(only.operator === "topic" && typed.has_operator)
    ) {
        return text_description(phrase(operator_descriptions[only.operator], only.negated));
    }
    const term = convert_suggestion_to_term(only, context);
    if (term === undefined) {
        return undefined;
    }
    switch (term.operator) {
        case "channel":
            return {kind: "channel", channel_id: term.operand, negated: term.negated};
        case "topic":
            return {kind: "topic", topic: term.operand, negated: term.negated};
        case "is":
            return text_description(phrase(is_descriptions[term.operand], term.negated));
        case "has":
            return text_description(phrase(has_descriptions[term.operand], term.negated));
        case "channels":
            return text_description(
                phrase(
                    term.operand === "public" && !sees_all_public_channels
                        ? visible_public_channels
                        : channels_descriptions[term.operand],
                    term.negated,
                ),
            );
        case "sender":
            if (term.operand !== context.current_user_id) {
                return undefined;
            }
            return text_description(
                term.negated
                    ? $t({defaultMessage: "Exclude messages you sent"})
                    : $t({defaultMessage: "Messages you sent"}),
            );
        case "in":
            return text_description(
                term.negated
                    ? $t(
                          {defaultMessage: "Exclude messages in {location}"},
                          {location: term.operand},
                      )
                    : $t({defaultMessage: "Messages in {location}"}, {location: term.operand}),
            );
        case "near":
            return text_description(
                $t({defaultMessage: "Messages around {message_id}"}, {message_id: term.operand}),
            );
        case "date": {
            const date = parse_date_operand(term.operand);
            return date === undefined
                ? undefined
                : text_description(
                      $t(
                          {defaultMessage: "Messages sent around {date}"},
                          {
                              date: intl.formatDate(date, {
                                  year: "numeric",
                                  month: "long",
                                  day: "numeric",
                              }),
                          },
                      ),
                  );
        }
        case "with":
            return text_description(unknown_operator());
        case "id":
            return text_description(
                $t({defaultMessage: "Message ID {message_id}"}, {message_id: term.operand}),
            );
    }
    return undefined;
}

// The parts of a suggestion: a pill for each valid term, a free text
// search, and the text of the others, such as an operator still to
// fill in.
export type SuggestionPart =
    | {kind: "pill"; term: NarrowCanonicalTerm}
    // A channel and its topic, shown as one, "#channel > topic".
    | {kind: "channel_topic"; channel_id: number; topic: string; negated: boolean}
    | {kind: "search"; query: string}
    | {kind: "text"; text: string};

export function suggestion_parts(
    search_string: string,
    context: NarrowTermContext,
    typed: TypedText,
): SuggestionPart[] {
    const suggestions = parse_search_string(search_string);
    const parts: SuggestionPart[] = [];
    for (const [index, suggestion] of suggestions.entries()) {
        if (suggestion.operator === "search") {
            parts.push({kind: "search", query: suggestion.operand});
            continue;
        }
        const term = convert_suggestion_to_term(suggestion, context);
        // An empty topic is the general chat, but not while it is the
        // operator that is suggested.
        const is_topic_operator =
            suggestion.operator === "topic" &&
            suggestion.operand === "" &&
            index === suggestions.length - 1 &&
            typed.ends_in_topic_operator;
        if (term === undefined || is_topic_operator) {
            parts.push({kind: "text", text: unparse_search_terms([suggestion])});
            continue;
        }
        const previous = parts.at(-1);
        if (
            term.operator === "topic" &&
            previous?.kind === "pill" &&
            previous.term.operator === "channel" &&
            !previous.term.negated &&
            context.channel_name(previous.term.operand) !== undefined
        ) {
            parts[parts.length - 1] = {
                kind: "channel_topic",
                channel_id: previous.term.operand,
                topic: term.operand,
                negated: term.negated,
            };
            continue;
        }
        parts.push({kind: "pill", term});
    }
    return parts;
}
