// What the suggestions of a search say they search for, as
// zulip/zulip's web/src/filter.ts describes them (Apache-2.0).

import {$t, intl} from "../i18n.ts";
import type {
    NarrowCanonicalTerm,
    NarrowTermContext,
    SearchTermSuggestion,
} from "../narrow_terms.ts";
import {
    convert_suggestion_to_term,
    parse_date_operand,
    parse_search_string,
    same_terms,
    unparse_search_terms,
} from "../narrow_terms.ts";
import {phrase_match} from "../util.ts";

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

// Whether the user is still typing the topic: operator, such as "to"
// or "-topi", as the web app's is_typing_topic_operator.
export function is_typing_topic_operator(text: string): boolean {
    const last = parse_search_string(text).at(-1);
    return last?.operator === "search" && phrase_match(last.operand.replace(/^-/, ""), "topic");
}

// What a filter of a suggestion says it searches for. Channels, topics
// and people are shown by name, as the rest of the app shows them.
export type SuggestionDescription =
    | {kind: "text"; text: string}
    | {kind: "search"; query: string}
    | {kind: "channel"; channel_id: number; negated: boolean}
    // The channel is known for a topic in it.
    | {kind: "topic"; topic: string; channel_id: number | undefined; negated: boolean}
    | {
          kind: "people";
          operator: "dm" | "dm-including" | "sender" | "mentions";
          user_ids: readonly number[];
          negated: boolean;
      };

function text_description(text: string | undefined): SuggestionDescription | undefined {
    return text === undefined ? undefined : {kind: "text", text};
}

// As the web app's search_description_as_html, such as "Starred
// messages".
function describe_term(
    term: NarrowCanonicalTerm,
    context: NarrowTermContext,
    // Guests and spectators see only some of the public channels.
    sees_all_public_channels: boolean,
): SuggestionDescription | undefined {
    const {negated} = term;
    switch (term.operator) {
        case "channel":
            return {kind: "channel", channel_id: term.operand, negated};
        case "topic":
            return {kind: "topic", topic: term.operand, channel_id: undefined, negated};
        case "is":
            return text_description(phrase(is_descriptions[term.operand], negated));
        case "has":
            return text_description(phrase(has_descriptions[term.operand], negated));
        case "channels":
            return text_description(
                phrase(
                    term.operand === "public" && !sees_all_public_channels
                        ? visible_public_channels
                        : channels_descriptions[term.operand],
                    negated,
                ),
            );
        case "dm":
        case "dm-including":
            return {kind: "people", operator: term.operator, user_ids: term.operand, negated};
        case "mentions":
            return {kind: "people", operator: "mentions", user_ids: [term.operand], negated};
        case "sender":
            if (term.operand !== context.current_user_id) {
                return {kind: "people", operator: "sender", user_ids: [term.operand], negated};
            }
            return text_description(
                negated
                    ? $t({defaultMessage: "Exclude messages you sent"})
                    : $t({defaultMessage: "Messages you sent"}),
            );
        case "in":
            return text_description(
                negated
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
        case "id":
            return text_description(
                $t({defaultMessage: "Message ID {message_id}"}, {message_id: term.operand}),
            );
    }
    // Left is "with", which Zulip means only for links to topics.
    return text_description(unknown_operator());
}

// A filter of a suggestion, as the user would type it. The term is
// undefined for an operator still to fill in, such as "sender:".
export type SuggestedFilter = SearchTermSuggestion & {term: NarrowCanonicalTerm | undefined};

export type SuggestionPart = {
    description: SuggestionDescription;
    // What the description is of, or the topic of a topic in a channel.
    filter: SuggestedFilter;
};

export type ReadSuggestion = {
    parts: SuggestionPart[];
    // All filters, or none where there are words to search for, which
    // no filter names.
    filters: SuggestedFilter[];
};

function to_filter(
    suggestion: SearchTermSuggestion,
    context: NarrowTermContext,
    // The user is still typing "topic:"; else it is the general chat.
    is_topic_operator: boolean,
): SuggestedFilter {
    const term = is_topic_operator ? undefined : convert_suggestion_to_term(suggestion, context);
    return {...suggestion, term};
}

function describe_filter(
    filter: SuggestedFilter,
    context: NarrowTermContext,
    sees_all_public_channels: boolean,
): SuggestionDescription {
    const description =
        filter.term !== undefined
            ? describe_term(filter.term, context, sees_all_public_channels)
            : filter.operand === ""
              ? text_description(phrase(operator_descriptions[filter.operator], filter.negated))
              : undefined;
    return description ?? {kind: "text", text: unparse_search_terms([filter])};
}

function positive_channel_id(term: NarrowCanonicalTerm | undefined): number | undefined {
    return term?.operator === "channel" && !term.negated ? term.operand : undefined;
}

// What a suggestion adds to the pills in the field, which it repeats.
export function read_suggestion(options: {
    search_string: string;
    pills: readonly NarrowCanonicalTerm[];
    context: NarrowTermContext;
    is_typing_topic: boolean;
    sees_all_public_channels: boolean;
}): ReadSuggestion {
    const {pills, context} = options;
    const suggestions = parse_search_string(options.search_string);
    const all = suggestions.map((suggestion, index) =>
        to_filter(
            suggestion,
            context,
            suggestion.operator === "topic" &&
                suggestion.operand === "" &&
                index === suggestions.length - 1 &&
                options.is_typing_topic,
        ),
    );
    const added = all.filter(
        ({term}) => term === undefined || pills.every((pill) => !same_terms([pill], [term])),
    );
    const filters = added.length > 0 ? added : all;
    const parts: SuggestionPart[] = [];
    let channel_id = pills.map((pill) => positive_channel_id(pill)).find((id) => id !== undefined);
    for (const filter of filters) {
        if (filter.operator === "search") {
            parts.push({description: {kind: "search", query: filter.operand}, filter});
            continue;
        }
        const description = describe_filter(filter, context, options.sees_all_public_channels);
        if (description.kind === "topic" && !description.negated && channel_id !== undefined) {
            // The topic names its channel too.
            if (positive_channel_id(parts.at(-1)?.filter.term) === channel_id) {
                parts.pop();
            }
            parts.push({description: {...description, channel_id}, filter});
            continue;
        }
        channel_id = positive_channel_id(filter.term) ?? channel_id;
        parts.push({description, filter});
    }
    const has_words = filters.some((filter) => filter.operator === "search");
    return {parts, filters: has_words ? [] : filters};
}
