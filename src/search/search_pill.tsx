// The search bar's pills and the rows of its suggestions, as
// zulip/zulip's web/src/search_pill.ts shows them (Apache-2.0): one
// pill for each term, with the people of a user operator by name and
// avatar; a suggestion of one term also says what it searches for, as
// web/templates/search_list_item.hbs shows it.

import "../pills/pill_list.css";

import type {JSX} from "@solidjs/web";
import {For, Show, createMemo} from "solid-js";

import {$t, $t_parts, intl} from "../i18n.ts";
import {ChannelIcon, CloseIcon, DeactivatedIcon} from "../icons.tsx";
import type {NarrowCanonicalTerm, NarrowTermContext} from "../narrow_terms.ts";
import {
    convert_suggestion_to_term,
    parse_date_operand,
    parse_search_string,
    unparse_search_terms,
} from "../narrow_terms.ts";
import {user_avatar_url} from "../people.ts";
import {use_app} from "../state/app_context.ts";
import {find_channel} from "../state/channel_info.ts";
import {TopicLabel} from "../topic_label.tsx";
import {topic_display_name} from "../topics.ts";
import {PersonNameMarks} from "../typeahead/person_typeahead_item.tsx";

import type {DatePillName} from "./date_suggestions.ts";
import {date_pill_name} from "./date_suggestions.ts";
import {phrase_match} from "./search_suggestions.ts";

const date_pill_names: Record<DatePillName, () => string> = {
    today: () => $t({defaultMessage: "today"}),
    yesterday: () => $t({defaultMessage: "yesterday"}),
    a_week_ago: () => $t({defaultMessage: "a week ago"}),
    a_month_ago: () => $t({defaultMessage: "a month ago"}),
};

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
        case "date": {
            const name = date_pill_name(term.operand);
            return name === undefined ? term.operand : date_pill_names[name]();
        }
    }
    return String(term.operand);
}

// The term without one of the people of a group direct message pill,
// as the web app's on_pill_exit removes one person from such a pill.
// Undefined where the term has no one else.
export function term_without_user(
    term: NarrowCanonicalTerm,
    user_id: number,
): NarrowCanonicalTerm | undefined {
    if (term.operator !== "dm" && term.operator !== "dm-including") {
        return undefined;
    }
    const operand = term.operand.filter((id) => id !== user_id);
    return operand.length === 0 ? undefined : {...term, operand};
}

function UserPillContent(props: {
    user_ids: readonly number[];
    // Gives each person a button that removes them from the pill.
    on_remove_user?: (user_id: number) => void;
}): JSX.Element {
    const {state} = use_app();
    return (
        <For each={props.user_ids}>
            {(user_id) => (
                <span
                    class={[
                        "search-pill-user",
                        {
                            "search-pill-deactivated-user":
                                state.users[user_id]?.is_active === false,
                        },
                    ]}
                >
                    <img
                        class="search-pill-avatar"
                        src={
                            state.users[user_id] === undefined
                                ? `/avatar/${user_id}`
                                : user_avatar_url(state.users[user_id])
                        }
                        alt=""
                    />
                    <Show when={state.users[user_id]?.is_active === false}>
                        <DeactivatedIcon class="search-pill-deactivated-icon" />
                    </Show>
                    <span dir="auto" class="search-pill-value">
                        <Show
                            when={state.users[user_id]}
                            fallback={$t({defaultMessage: "Unknown user"})}
                        >
                            {(user) => (
                                <>
                                    {user().full_name}
                                    <PersonNameMarks user={user()} />
                                </>
                            )}
                        </Show>
                    </span>
                    <Show when={props.on_remove_user}>
                        {(on_remove_user) => (
                            <PillRemoveButton
                                on_remove={() => {
                                    on_remove_user()(user_id);
                                }}
                            />
                        )}
                    </Show>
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
                                find_channel(state, id)?.name ??
                                $t({defaultMessage: "Unknown channel"}),
                            empty_topic: topic_display_name("", state.realm),
                        })}
                    </span>
                }
            >
                {(ids) => <UserPillContent user_ids={ids()} />}
            </Show>
        </>
    );
}

function PillRemoveButton(props: {on_remove: () => void}): JSX.Element {
    return (
        <button
            type="button"
            class="pill-button pill-remove"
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
            <CloseIcon class="pill-button-icon" />
        </button>
    );
}

// A pill of a group direct message names each person with a button
// that removes only them, as the web app's search_user_pill.hbs.
export function SearchPill(props: {
    term: NarrowCanonicalTerm;
    on_remove: () => void;
    on_change: (term: NarrowCanonicalTerm) => void;
}): JSX.Element {
    const group_user_ids = (): readonly number[] | undefined =>
        (props.term.operator === "dm" || props.term.operator === "dm-including") &&
        props.term.operand.length > 1
            ? props.term.operand
            : undefined;
    return (
        <span
            class={["search-pill", {"search-pill-group": group_user_ids() !== undefined}]}
            role="listitem"
            // The search bar moves the focus between its pills.
            tabindex="-1"
        >
            <Show
                when={group_user_ids()}
                fallback={
                    <>
                        <SearchPillContent term={props.term} />
                        <PillRemoveButton on_remove={props.on_remove} />
                    </>
                }
            >
                {(user_ids) => (
                    <>
                        <span class="search-pill-operator">
                            {`${props.term.negated ? "-" : ""}${props.term.operator}:`}
                        </span>
                        <UserPillContent
                            user_ids={user_ids()}
                            on_remove_user={(user_id) => {
                                const term = term_without_user(props.term, user_id);
                                if (term === undefined) {
                                    props.on_remove();
                                } else {
                                    props.on_change(term);
                                }
                            }}
                        />
                    </>
                )}
            </Show>
        </span>
    );
}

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
            return text_description(phrase(channels_descriptions[term.operand], term.negated));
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

// A channel inline with text, as decorated_channel_name shows it: its
// icon, uncolored, and its name.
function InlineChannelName(props: {channel_id: number}): JSX.Element {
    const {state} = use_app();
    const channel = createMemo(() => find_channel(state, props.channel_id));
    return (
        <span class="search-suggestion-channel">
            <Show when={channel()}>
                {(info) => <ChannelIcon channel={info()} class="search-suggestion-channel-icon" />}
            </Show>
            {channel()?.name ?? $t({defaultMessage: "Unknown channel"})}
        </span>
    );
}

function TopicName(props: {topic: string}): JSX.Element {
    return (
        <span class={{"search-suggestion-empty-topic": props.topic === ""}}>
            <TopicLabel topic={props.topic} />
        </span>
    );
}

function SuggestionDescriptionText(props: {description: SuggestionDescription}): JSX.Element {
    const parts = (): (string | JSX.Element)[] => {
        const {description} = props;
        if (description.kind === "text") {
            return [description.text];
        }
        if (description.kind === "channel") {
            const channel = (): JSX.Element => (
                <InlineChannelName channel_id={description.channel_id} />
            );
            return description.negated
                ? $t_parts<JSX.Element>(
                      {defaultMessage: "Exclude messages in <z-channel></z-channel>"},
                      {"z-channel": channel},
                  )
                : $t_parts<JSX.Element>(
                      {defaultMessage: "Messages in <z-channel></z-channel>"},
                      {"z-channel": channel},
                  );
        }
        const topic = (): JSX.Element => <TopicName topic={description.topic} />;
        return description.negated
            ? $t_parts<JSX.Element>(
                  {defaultMessage: "Exclude topic <z-topic></z-topic>"},
                  {"z-topic": topic},
              )
            : $t_parts<JSX.Element>(
                  {defaultMessage: "Topic <z-topic></z-topic>"},
                  {"z-topic": topic},
              );
    };
    return <span class="search-suggestion-description">{parts()}</span>;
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

// "#channel > topic", as the web app's combined pill.
function ChannelTopicPillContent(props: {
    channel_id: number;
    topic: string;
    negated: boolean;
}): JSX.Element {
    return (
        <span class="search-pill-value">
            {props.negated ? "-" : ""}
            <InlineChannelName channel_id={props.channel_id} />
            {" > "}
            <TopicName topic={props.topic} />
        </span>
    );
}

function pill_content(
    part: Extract<SuggestionPart, {kind: "pill" | "channel_topic"}>,
): JSX.Element {
    return part.kind === "pill" ? (
        <SearchPillContent term={part.term} />
    ) : (
        <ChannelTopicPillContent
            channel_id={part.channel_id}
            topic={part.topic}
            negated={part.negated}
        />
    );
}

function SuggestionPartView(props: {part: SuggestionPart; first: boolean}): JSX.Element {
    const pill = (): Extract<SuggestionPart, {kind: "pill" | "channel_topic"}> | undefined =>
        props.part.kind === "pill" || props.part.kind === "channel_topic" ? props.part : undefined;
    const text = (): string => {
        const {part} = props;
        if (part.kind === "search") {
            // Among pills, a text search says what it searches for,
            // as in the web app.
            return props.first
                ? $t({defaultMessage: "Search for {query}"}, {query: part.query})
                : $t({defaultMessage: "search for {query}"}, {query: part.query});
        }
        return part.kind === "text" ? part.text : "";
    };
    return (
        <Show
            when={pill()}
            fallback={
                <span
                    class={
                        props.part.kind === "search"
                            ? "search-suggestion-description"
                            : "search-suggestion-text"
                    }
                >
                    {text()}
                </span>
            }
        >
            {(part) => (
                <span class="search-pill search-suggestion-pill">{pill_content(part())}</span>
            )}
        </Show>
    );
}

export function SearchSuggestionItem(props: {
    search_string: string;
    typed: TypedText;
    context: NarrowTermContext;
}): JSX.Element {
    const description = (): SuggestionDescription | undefined =>
        describe_suggestion(props.search_string, props.context, props.typed);
    // A free text search alone is its description.
    const parts = (): SuggestionPart[] => {
        const [only, ...rest] = parse_search_string(props.search_string);
        return only?.operator === "search" && rest.length === 0
            ? []
            : suggestion_parts(props.search_string, props.context, props.typed);
    };
    return (
        <span class="search-suggestion">
            <For each={parts()}>
                {(part, index) => <SuggestionPartView part={part} first={index() === 0} />}
            </For>
            <Show when={description()}>
                {(text) => <SuggestionDescriptionText description={text()} />}
            </Show>
        </span>
    );
}
