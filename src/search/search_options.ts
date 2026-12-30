// What the search suggests for its pills and text.

import {createMemo, deep, merge, untrack} from "solid-js";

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

import {current_narrow_lines, get_search_suggestions} from "./search_suggestions.ts";
import {is_typing_topic_operator} from "./suggestion_descriptions.ts";

// The recency of people and topics, and up to which older message.
type RecencyAsOf = {
    oldest_message_id: number | undefined;
    snapshot: LazySnapshot<Recency>;
};

export type SearchOptions = {
    context: NarrowTermContext;
    is_typing_topic: () => boolean;
    // What names are matched against: the words that are not an operator.
    query: () => string;
    // Whether there is neither a pill nor text.
    is_empty: () => boolean;
    // The suggestions that search in the current view.
    current_view: () => ReadonlySet<string>;
    // Search strings, best first.
    options: () => string[];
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
    const is_typing_topic = createMemo(() => is_typing_topic_operator(text()));
    const query = createMemo(() =>
        parse_search_string(text())
            .map((term) => term.operand)
            .join(" "),
    );
    const is_empty = (): boolean => pills().length === 0 && text().trim() === "";
    const current_view = createMemo(
        () => new Set(current_narrow_lines(input.narrow(), context).map((line) => line.join(" "))),
    );
    // They stay as they are when messages arrive, so that Enter or a
    // click picks what the user sees. There are more once a channel's
    // topics are fetched.
    const options = createMemo(() => {
        const looked_up = {
            pill_terms: pills(),
            text: text(),
            narrow: input.narrow(),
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
    return {
        context,
        is_typing_topic,
        query,
        is_empty,
        current_view,
        options,
    };
}
