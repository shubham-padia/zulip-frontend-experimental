// What the search window suggests for its pills and text.

import {createMemo, createSignal, deep, merge} from "solid-js";

import type {NarrowCanonicalTerm, NarrowTermContext} from "../narrow_terms.ts";
import {parse_search_string} from "../narrow_terms.ts";
import type {Narrow} from "../narrow_url.ts";
import {use_app} from "../state/app_context.ts";
import {with_plain_users} from "../state/plain_state.ts";
import {create_recency_snapshot} from "../typeahead/people_ranking.ts";

import type {SearchGroup, SearchGroupKind, SearchOption} from "./search_results.ts";
import {group_options, group_suggestions_by_kind} from "./search_results.ts";
import {current_narrow_lines, get_search_suggestions} from "./search_suggestions.ts";
import type {TypedText} from "./suggestion_descriptions.ts";
import {read_typed_text} from "./suggestion_descriptions.ts";

export type SearchOptions = {
    typed: () => TypedText;
    // What names are matched against: the words that are not an operator.
    query: () => string;
    // Whether there is neither a pill nor text.
    is_empty: () => boolean;
    // Whether there are only words to look for.
    is_plain_text: () => boolean;
    // The suggestions that search in the current view.
    current_view: () => ReadonlySet<string>;
    groups: () => SearchGroup[];
    options: () => SearchOption[];
    // Shows all of a group's suggestions, until the user types.
    expand: (kind: SearchGroupKind) => void;
    // When a topic last had a message, if the app has that message.
    topic_timestamp: (channel_id: number, topic: string) => number | undefined;
};

export function create_search_options(input: {
    narrow: () => Narrow | undefined;
    pills: () => NarrowCanonicalTerm[];
    text: () => string;
    context: NarrowTermContext;
}): SearchOptions {
    const {state, actions} = use_app();
    const {pills, text, context} = input;
    // How recently people wrote and topics had messages, kept while
    // the window is open.
    const recency = create_recency_snapshot(state);

    // Most keys leave it as it is, and then the suggestions that stay
    // in the list are not drawn again.
    const typed = createMemo(() => read_typed_text(text()), {
        equals: (a, b) =>
            a.has_operator === b.has_operator &&
            a.ends_in_topic_operator === b.ends_in_topic_operator,
    });
    const query = createMemo(() =>
        parse_search_string(text())
            .map((term) => term.operand)
            .join(" "),
    );
    const is_empty = (): boolean => pills().length === 0 && text().trim() === "";
    const is_plain_text = (): boolean =>
        pills().length === 0 && text().trim() !== "" && !typed().has_operator;
    const current_view = createMemo(
        () =>
            new Set(
                current_narrow_lines(input.narrow(), state.current_user_id).map((line) =>
                    line.join(" "),
                ),
            ),
    );
    const [expanded, set_expanded] = createSignal((): ReadonlySet<SearchGroupKind> => {
        text();
        return new Set();
    });

    // A plain copy, as with the users, since a word is looked for in
    // all topics on every key.
    const plain_topics = createMemo(() => deep(state.topics), {lazy: true});
    const searched_state = merge(with_plain_users(state), {
        get topics() {
            return plain_topics();
        },
    });
    const suggestions = createMemo(() =>
        get_search_suggestions({
            pill_terms: pills(),
            text: text(),
            narrow: input.narrow(),
            state: searched_state,
            context,
            get_recency: recency.get,
            load_channel_topics: actions.load_channel_topics,
            // Many people must not leave out the topics.
            ...(is_plain_text() && {limit: Infinity}),
        }),
    );
    const groups = createMemo(() =>
        group_suggestions_by_kind({
            suggestions: suggestions(),
            current_view: is_empty() ? current_view() : new Set(),
            typed: typed(),
            is_plain_text: is_plain_text(),
            expanded: expanded(),
        }),
    );
    const options = createMemo(() => groups().flatMap((group) => group_options(group)));

    return {
        typed,
        query,
        is_empty,
        is_plain_text,
        current_view,
        groups,
        options,
        expand(kind) {
            set_expanded(new Set([...expanded(), kind]));
        },
        topic_timestamp(channel_id, topic) {
            const message_id = recency.get().channel_topics.get(channel_id)?.get(topic);
            return message_id === undefined ? undefined : state.messages[message_id]?.timestamp;
        },
    };
}
