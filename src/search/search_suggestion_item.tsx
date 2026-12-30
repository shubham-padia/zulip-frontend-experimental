// A suggestion of a search: what it finds, in words, after its sign,
// and at the end the filters to type for it, as in zulip/zulip's
// web/templates/search_list_item.hbs (Apache-2.0).

import type {JSX} from "@solidjs/web";
import {For, Show, createMemo} from "solid-js";

import {KeyboardKey} from "../controls/keyboard_key.tsx";
import {$t, $t_parts} from "../i18n.ts";
import type {NarrowCanonicalTerm, NarrowTermContext} from "../narrow_terms.ts";
import {RESOLVED_TOPIC_PREFIX, is_resolved} from "../resolved_topic.ts";
import {use_app} from "../state/app_context.ts";
import {find_channel} from "../state/channel_info.ts";
import {is_current_user_guest} from "../state/permissions.ts";
import {ResolvedTopicCheck} from "../topic_label.tsx";
import {get_final_topic_display_name} from "../topics.ts";
import {PersonNameMarks} from "../typeahead/person_typeahead_item.tsx";

import {date_pill_name} from "./date_suggestions.ts";
import {FilterSign} from "./filter_sign.tsx";
import {split_matches} from "./split_matches.ts";
import type {SuggestionDescription, SuggestionPart} from "./suggestion_descriptions.ts";
import {read_suggestion} from "./suggestion_descriptions.ts";
import {display_names, filters_text} from "./term_labels.ts";

type Described<Kind extends SuggestionDescription["kind"]> = Extract<
    SuggestionDescription,
    {kind: Kind}
>;

// Bolds the starts of any words, as the web app's search does.
// MatchedText bolds the typed text as a whole.
function MatchedName(props: {text: string; query: string}): JSX.Element {
    return (
        <For each={split_matches(props.text, props.query)} keyed={false}>
            {(part) => (
                <Show when={part().matches} fallback={part().text}>
                    <b class="search-suggestion-match">{part().text}</b>
                </Show>
            )}
        </For>
    );
}

function ChannelName(props: {channel_id: number; query: string}): JSX.Element {
    const {state} = use_app();
    return (
        <span dir="auto" class="search-suggestion-name">
            {"#"}
            <MatchedName
                text={
                    find_channel(state, props.channel_id)?.name ??
                    $t({defaultMessage: "Unknown channel"})
                }
                query={props.query}
            />
        </span>
    );
}

function TopicName(props: {topic: string; query: string}): JSX.Element {
    const {state} = use_app();
    return (
        <span
            dir="auto"
            class={[
                "search-suggestion-name",
                {"search-suggestion-empty-topic": props.topic === ""},
            ]}
        >
            <Show when={is_resolved(props.topic)}>
                <ResolvedTopicCheck />
            </Show>
            <MatchedName
                text={get_final_topic_display_name(
                    is_resolved(props.topic)
                        ? props.topic.slice(RESOLVED_TOPIC_PREFIX.length)
                        : props.topic,
                    state.realm,
                )}
                query={props.query}
            />
        </span>
    );
}

// A topic after its channel, as in the title of its view.
function TopicInChannel(props: {channel_id: number; topic: string; query: string}): JSX.Element {
    const {state} = use_app();
    return (
        <>
            <span dir="auto">
                {find_channel(state, props.channel_id)?.name ??
                    $t({defaultMessage: "Unknown channel"})}
            </span>
            <span class="search-suggestion-in"> › </span>
            <TopicName topic={props.topic} query={props.query} />
        </>
    );
}

function PeopleNames(props: {user_ids: readonly number[]; query: string}): JSX.Element {
    const {state} = use_app();
    return (
        <For each={props.user_ids}>
            {(user_id, index) => (
                <>
                    {index() > 0 && ", "}
                    <span dir="auto" class="search-suggestion-name">
                        <Show
                            when={state.users[user_id]}
                            fallback={$t({defaultMessage: "Unknown user"})}
                        >
                            {(user) => (
                                <>
                                    <MatchedName text={user().full_name} query={props.query} />
                                    <PersonNameMarks user={user()} />
                                </>
                            )}
                        </Show>
                    </span>
                </>
            )}
        </For>
    );
}

type Parts = (string | JSX.Element)[];

function people_parts(people: Described<"people">, name: () => JSX.Element): Parts {
    const values = {"z-people": name};
    switch (people.operator) {
        case "dm":
            return people.negated
                ? $t_parts<JSX.Element>(
                      {defaultMessage: "Exclude direct messages with <z-people></z-people>"},
                      values,
                  )
                : $t_parts<JSX.Element>(
                      {defaultMessage: "Direct messages with <z-people></z-people>"},
                      values,
                  );
        case "dm-including":
            return people.negated
                ? $t_parts<JSX.Element>(
                      {defaultMessage: "Exclude direct messages including <z-people></z-people>"},
                      values,
                  )
                : $t_parts<JSX.Element>(
                      {defaultMessage: "Direct messages including <z-people></z-people>"},
                      values,
                  );
        case "sender":
            return people.negated
                ? $t_parts<JSX.Element>(
                      {defaultMessage: "Exclude messages sent by <z-people></z-people>"},
                      values,
                  )
                : $t_parts<JSX.Element>({defaultMessage: "Sent by <z-people></z-people>"}, values);
    }
    return people.negated
        ? $t_parts<JSX.Element>(
              {defaultMessage: "Exclude messages mentioning <z-people></z-people>"},
              values,
          )
        : $t_parts<JSX.Element>(
              {defaultMessage: "Messages mentioning <z-people></z-people>"},
              values,
          );
}

function description_parts(description: SuggestionDescription, query: () => string): Parts {
    switch (description.kind) {
        case "text":
            return [description.text];
        case "search":
            return $t_parts<JSX.Element>(
                {defaultMessage: "Search for <z-query></z-query>"},
                {
                    "z-query": () => (
                        <b dir="auto" class="search-suggestion-query">
                            {description.query}
                        </b>
                    ),
                },
            );
        case "channel": {
            const name = (): JSX.Element => (
                <ChannelName channel_id={description.channel_id} query={query()} />
            );
            return description.negated
                ? $t_parts<JSX.Element>(
                      {defaultMessage: "Exclude messages in <z-channel></z-channel>"},
                      {"z-channel": name},
                  )
                : $t_parts<JSX.Element>(
                      {defaultMessage: "Messages in <z-channel></z-channel>"},
                      {"z-channel": name},
                  );
        }
        case "topic": {
            const {topic, channel_id} = description;
            if (channel_id !== undefined) {
                return [<TopicInChannel channel_id={channel_id} topic={topic} query={query()} />];
            }
            const name = (): JSX.Element => <TopicName topic={topic} query={query()} />;
            return description.negated
                ? $t_parts<JSX.Element>(
                      {defaultMessage: "Exclude topic <z-topic></z-topic>"},
                      {"z-topic": name},
                  )
                : $t_parts<JSX.Element>(
                      {defaultMessage: "Topic <z-topic></z-topic>"},
                      {"z-topic": name},
                  );
        }
    }
    return people_parts(description, () => (
        <PeopleNames user_ids={description.user_ids} query={query()} />
    ));
}

export function SearchSuggestionItem(props: {
    search_string: string;
    pills: readonly NarrowCanonicalTerm[];
    is_typing_topic: boolean;
    // What the names are matched against.
    query: string;
    context: NarrowTermContext;
}): JSX.Element {
    const {state} = use_app();
    const suggestion = createMemo(() =>
        read_suggestion({
            search_string: props.search_string,
            pills: props.pills,
            context: props.context,
            is_typing_topic: props.is_typing_topic,
            sees_all_public_channels: !state.is_spectator && !is_current_user_guest(state),
        }),
    );
    // The last filter is what the user is looking for now.
    const main_part = (): SuggestionPart | undefined => suggestion().parts.at(-1);
    // Such as "today", where the words say only the date.
    const has_named_date = (): boolean =>
        suggestion().filters.some(
            ({term}) => term?.operator === "date" && date_pill_name(term.operand) !== undefined,
        );
    return (
        <>
            <Show when={main_part()}>
                {(part) => {
                    const channel_id = (): number | undefined => {
                        const {description} = part();
                        return description.kind === "topic" ? description.channel_id : undefined;
                    };
                    return <FilterSign filter={part().filter} channel_id={channel_id()} />;
                }}
            </Show>
            <span dir="auto" class="search-suggestion">
                <For each={suggestion().parts} keyed={false}>
                    {(part, index) => (
                        <>
                            {index > 0 && <span class="search-suggestion-in"> · </span>}
                            {description_parts(part().description, () => props.query)}
                        </>
                    )}
                </For>
            </span>
            <Show
                when={suggestion().filters.length > 0}
                fallback={
                    <span class="search-suggestion-enter" aria-hidden="true">
                        <KeyboardKey>Enter</KeyboardKey>
                    </span>
                }
            >
                {/* What the row says, in the words of the search. */}
                <span
                    class={[
                        "search-suggestion-filter",
                        {"search-suggestion-filter-says-more": has_named_date()},
                    ]}
                    aria-hidden="true"
                >
                    {/* Reads as it is typed in every language. */}
                    <bdi dir="ltr">{filters_text(suggestion().filters, display_names(state))}</bdi>
                </span>
            </Show>
        </>
    );
}
