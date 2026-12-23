// What the search window suggests for its pills and text.

import {createMemo, createSignal, deep, merge, untrack} from "solid-js";

import type {NarrowCanonicalTerm, NarrowTermContext} from "../narrow_terms.ts";
import {parse_search_string} from "../narrow_terms.ts";
import type {Narrow} from "../narrow_url.ts";
import {use_app} from "../state/app_context.ts";
import {make_narrow_url_context} from "../state/narrow_url_context.ts";
import {
    plain_channels,
    plain_unsubscribed_channels,
    with_plain_users,
} from "../state/plain_state.ts";
import type {LazySnapshot} from "../typeahead/lazy_snapshot.ts";
import {create_recency_snapshot} from "../typeahead/people_ranking.ts";
import type {Recency} from "../typeahead/people_ranking.ts";

import type {SearchGroup, SearchGroupKind, SearchOption} from "./search_results.ts";
import {group_options, group_suggestions_by_kind} from "./search_results.ts";
import {current_narrow_lines, get_search_suggestions} from "./search_suggestions.ts";
import type {TypedText} from "./suggestion_descriptions.ts";
import {read_typed_text} from "./suggestion_descriptions.ts";

// The recency of people and topics, and up to which older message.
type RecencyAsOf = {
    oldest_message_id: number | undefined;
    snapshot: LazySnapshot<Recency>;
};

export type SearchOptions = {
    context: NarrowTermContext;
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
}): SearchOptions {
    const {state, actions} = use_app();
    const {pills, text} = input;
    // Plain copies, as with the users, since a word is looked for in
    // all channels and topics on every key.
    const plain_topics = createMemo(() => deep(state.topics), {lazy: true});
    const searched_state = merge(with_plain_users(state), {
        get channels() {
            return plain_channels(state);
        },
        get unsubscribed_channels() {
            return plain_unsubscribed_channels(state);
        },
        get topics() {
            return plain_topics();
        },
    });
    const context = make_narrow_url_context(searched_state);
    // How recently people wrote and topics had messages. Kept until
    // the user types on, as older messages arrive, so that suggestions
    // don't move under the highlight.
    const recency = createMemo((previous?: RecencyAsOf): RecencyAsOf => {
        text();
        const oldest_message_id = untrack(() => state.recent_view_history.oldest_message_id);
        return previous !== undefined && previous.oldest_message_id === oldest_message_id
            ? previous
            : {oldest_message_id, snapshot: create_recency_snapshot(state)};
    });
    const get_recency = (): Recency => recency().snapshot.get();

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

    // They stay as they are when messages arrive, so that Enter or a
    // click picks what the user sees. There are more once a channel's
    // topics are fetched.
    const suggestions = createMemo(() => {
        const looked_up = {
            pill_terms: pills(),
            text: text(),
            narrow: input.narrow(),
            // Many people must not leave out the topics.
            ...(is_plain_text() && {limit: Infinity}),
        };
        Object.keys(state.fetched_topics);
        return untrack(() =>
            get_search_suggestions({
                ...looked_up,
                state: searched_state,
                context,
                get_recency,
                load_channel_topics: actions.load_channel_topics,
            }),
        );
    });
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
        context,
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
            const message_id = get_recency().channel_topics.get(channel_id)?.get(topic);
            return message_id === undefined ? undefined : state.messages[message_id]?.timestamp;
        },
    };
}
