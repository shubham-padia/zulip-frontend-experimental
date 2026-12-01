// The search bar's pills and the rows of its suggestions, as
// zulip/zulip's web/src/search_pill.ts shows them (Apache-2.0): one
// pill for each term, with the people of a user operator by name and
// avatar; a suggestion of one term also says what it searches for.

import type {JSX} from "@solidjs/web";
import {For, Show} from "solid-js";

import {$t} from "../i18n.ts";
import {CloseIcon} from "../icons.tsx";
import type {NarrowCanonicalTerm, NarrowTermContext} from "../narrow_terms.ts";
import {
    convert_suggestion_to_term,
    parse_search_string,
    unparse_search_terms,
} from "../narrow_terms.ts";
import {use_app} from "../state/app_context.ts";
import {user_avatar_url} from "../typeahead/person_typeahead_item.tsx";
import {get_final_topic_display_name} from "../typeahead/typeahead_helper.ts";

// What a pill or a suggestion shows for a term: the operator, and the
// operand by name.
function term_operand_label(
    term: NarrowCanonicalTerm,
    names: {channel: (id: number) => string; empty_topic: string},
): string {
    switch (term.operator) {
        case "channel":
            return names.channel(term.operand);
        case "topic":
            return term.operand === "" ? names.empty_topic : term.operand;
    }
    return String(term.operand);
}

function UserPillContent(props: {user_ids: readonly number[]}): JSX.Element {
    const {state} = use_app();
    return (
        <For each={props.user_ids}>
            {(user_id) => (
                <span class="search-pill-user">
                    <img
                        class="search-pill-avatar"
                        src={
                            state.users[user_id] === undefined
                                ? `/avatar/${user_id}`
                                : user_avatar_url(state.users[user_id])
                        }
                        alt=""
                    />
                    <span class="search-pill-value">
                        {state.users[user_id]?.full_name ?? $t({defaultMessage: "Unknown user"})}
                    </span>
                </span>
            )}
        </For>
    );
}

// A term as a pill, without the button to remove it.
export function SearchPillContent(props: {term: NarrowCanonicalTerm}): JSX.Element {
    const {state} = use_app();
    const user_ids = (): readonly number[] | undefined => {
        const {term} = props;
        switch (term.operator) {
            case "dm":
            case "dm-including":
                return term.operand;
            case "sender":
            case "mentions":
                return [term.operand];
        }
        return undefined;
    };
    return (
        <>
            <span class="search-pill-operator">
                {`${props.term.negated ? "-" : ""}${props.term.operator}:`}
            </span>
            <Show
                when={user_ids()}
                fallback={
                    <span
                        class={[
                            "search-pill-value",
                            {
                                "search-pill-empty-topic":
                                    props.term.operator === "topic" && props.term.operand === "",
                            },
                        ]}
                    >
                        {term_operand_label(props.term, {
                            channel: (id) =>
                                state.channels[id]?.name ?? $t({defaultMessage: "Unknown channel"}),
                            empty_topic: get_final_topic_display_name("", state.realm),
                        })}
                    </span>
                }
            >
                {(ids) => <UserPillContent user_ids={ids()} />}
            </Show>
        </>
    );
}

export function SearchPill(props: {term: NarrowCanonicalTerm; on_remove: () => void}): JSX.Element {
    return (
        <span class="search-pill" role="listitem">
            <SearchPillContent term={props.term} />
            <button
                type="button"
                class="search-pill-remove"
                tabindex="-1"
                aria-label={$t({defaultMessage: "Remove"})}
                // Keep the focus in the search field.
                onMouseDown={(event) => {
                    event.preventDefault();
                }}
                onClick={() => {
                    props.on_remove();
                }}
            >
                <CloseIcon class="search-pill-remove-icon" />
            </button>
        </span>
    );
}

const is_descriptions: Record<string, () => string> = {
    dm: () => $t({defaultMessage: "Direct messages"}),
    starred: () => $t({defaultMessage: "Starred messages"}),
    mentioned: () => $t({defaultMessage: "Messages that mention you"}),
    alerted: () => $t({defaultMessage: "Alerted messages"}),
    unread: () => $t({defaultMessage: "Unread messages"}),
    resolved: () => $t({defaultMessage: "Resolved topics"}),
    followed: () => $t({defaultMessage: "Followed topics"}),
    muted: () => $t({defaultMessage: "Muted messages"}),
};

const has_descriptions: Record<string, () => string> = {
    link: () => $t({defaultMessage: "Messages with links"}),
    image: () => $t({defaultMessage: "Messages with images"}),
    attachment: () => $t({defaultMessage: "Messages with attachments"}),
    reaction: () => $t({defaultMessage: "Messages with reactions"}),
};

const operator_descriptions: Record<string, () => string> = {
    channel: () => $t({defaultMessage: "Messages in a specific channel"}),
    channels: () => $t({defaultMessage: "Channel type"}),
    topic: () => $t({defaultMessage: "Topic"}),
    dm: () => $t({defaultMessage: "Direct messages with"}),
    "dm-including": () => $t({defaultMessage: "Direct messages including"}),
    sender: () => $t({defaultMessage: "Sent by"}),
    mentions: () => $t({defaultMessage: "Messages mentioning"}),
    near: () => $t({defaultMessage: "Messages around"}),
};

// What a one-term suggestion searches for, as the web app's
// search_description_as_html, such as "Starred messages".
export function describe_suggestion(
    search_string: string,
    context: NarrowTermContext,
): string | undefined {
    const terms = parse_search_string(search_string);
    const [only] = terms;
    if (terms.length !== 1 || only === undefined) {
        return undefined;
    }
    if (only.operator === "search") {
        return $t({defaultMessage: "Search for {query}"}, {query: only.operand});
    }
    // An operator to fill in, such as "sender:".
    if (only.operand === "" && only.operator !== "topic") {
        const description = operator_descriptions[only.operator]?.();
        if (description === undefined) {
            return undefined;
        }
        return only.negated
            ? $t({defaultMessage: "Exclude: {description}"}, {description})
            : description;
    }
    const term = convert_suggestion_to_term(only, context);
    if (term === undefined) {
        return undefined;
    }
    let description: string | undefined;
    if (term.operator === "is") {
        description = is_descriptions[term.operand]?.();
    } else if (term.operator === "has") {
        description = has_descriptions[term.operand]?.();
    } else if (term.operator === "sender" && term.operand === context.current_user_id) {
        return term.negated
            ? $t({defaultMessage: "Exclude messages you sent"})
            : $t({defaultMessage: "Messages you sent"});
    } else if (term.operator === "channels") {
        description =
            term.operand === "public"
                ? $t({defaultMessage: "All public channels"})
                : term.operand === "web-public"
                  ? $t({defaultMessage: "All web-public channels"})
                  : $t({defaultMessage: "Archived channels"});
    }
    if (description === undefined) {
        return undefined;
    }
    return term.negated
        ? $t({defaultMessage: "Exclude: {description}"}, {description})
        : description;
}

// The parts of a suggestion: a pill for each valid term, and the
// text of the others, such as an operator still to fill in.
export type SuggestionPart =
    {kind: "pill"; term: NarrowCanonicalTerm} | {kind: "text"; text: string};

export function suggestion_parts(
    search_string: string,
    context: NarrowTermContext,
): SuggestionPart[] {
    return parse_search_string(search_string).map((suggestion) => {
        const term =
            suggestion.operator === "search"
                ? undefined
                : convert_suggestion_to_term(suggestion, context);
        return term === undefined
            ? {kind: "text", text: unparse_search_terms([suggestion])}
            : {kind: "pill", term};
    });
}

export function SearchSuggestionItem(props: {
    search_string: string;
    context: NarrowTermContext;
}): JSX.Element {
    const description = (): string | undefined =>
        describe_suggestion(props.search_string, props.context);
    // A free text search says what it searches for, without a pill.
    const parts = (): SuggestionPart[] => {
        const [only, ...rest] = parse_search_string(props.search_string);
        return only?.operator === "search" && rest.length === 0
            ? []
            : suggestion_parts(props.search_string, props.context);
    };
    return (
        <span class="search-suggestion">
            <For each={parts()}>
                {(part) => (
                    <Show
                        when={part.kind === "pill" ? part.term : undefined}
                        fallback={
                            <span class="search-suggestion-text">
                                {part.kind === "text" ? part.text : ""}
                            </span>
                        }
                    >
                        {(term) => (
                            <span class="search-pill search-suggestion-pill">
                                <SearchPillContent term={term()} />
                            </span>
                        )}
                    </Show>
                )}
            </For>
            <Show when={description()}>
                {(text) => <span class="search-suggestion-description">{text()}</span>}
            </Show>
        </span>
    );
}
