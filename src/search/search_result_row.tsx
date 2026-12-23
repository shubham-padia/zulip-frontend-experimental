// What a row of the search window shows: a place or a person with
// its picture, and any other search as its pills.

import type {JSX} from "@solidjs/web";
import {For, Match, Show, Switch, createMemo} from "solid-js";

import {ChannelTile} from "../channels/channel_tile.tsx";
import {relative_time_string} from "../dates.ts";
import {$t, intl} from "../i18n.ts";
import {SearchIcon, UsersIcon} from "../icons.tsx";
import type {NarrowTermContext} from "../narrow_terms.ts";
import {parse_search_string} from "../narrow_terms.ts";
import {RenderedText} from "../rendered_markdown/rendered_text.tsx";
import {use_app} from "../state/app_context.ts";
import {find_channel} from "../state/channel_info.ts";
import type {ChannelInfo} from "../state/types.ts";
import {topic_display_name} from "../topics.ts";
import {PersonNameMarks} from "../typeahead/person_typeahead_item.tsx";
import {UserPicture} from "../user_picture/user_picture.tsx";

import type {SearchDestination} from "./search_results.ts";
import {search_destination, split_matches} from "./search_results.ts";
import {SearchSuggestionItem} from "./search_suggestion_item.tsx";
import type {TypedText} from "./suggestion_descriptions.ts";

function MatchedText(props: {text: string; query: string}): JSX.Element {
    return (
        <For each={split_matches(props.text, props.query)} keyed={false}>
            {(part) => (
                <Show when={part().matches} fallback={part().text}>
                    <b class="search-result-match">{part().text}</b>
                </Show>
            )}
        </For>
    );
}

function TopicResult(props: {
    channel: ChannelInfo;
    topic: string;
    query: string;
    // When the topic's newest message was sent, if known.
    last_timestamp: number | undefined;
}): JSX.Element {
    const {state} = use_app();
    return (
        <>
            <ChannelTile channel={props.channel} />
            <span class="search-result-text">
                <span
                    dir="auto"
                    class={[
                        "search-result-name",
                        {"search-result-empty-topic": props.topic === ""},
                    ]}
                >
                    <MatchedText
                        text={topic_display_name(props.topic, state.realm)}
                        query={props.query}
                    />
                </span>
                <span dir="auto" class="search-result-detail">
                    {props.channel.name}
                </span>
            </span>
            <Show when={props.last_timestamp}>
                {(timestamp) => (
                    <span class="search-result-aside">
                        {relative_time_string(timestamp(), new Date(), "short")}
                    </span>
                )}
            </Show>
        </>
    );
}

function ChannelResult(props: {channel: ChannelInfo; query: string}): JSX.Element {
    const subscriber_count = (): number => props.channel.subscriber_count ?? 0;
    return (
        <>
            <ChannelTile channel={props.channel} />
            <span class="search-result-text">
                <span dir="auto" class="search-result-name">
                    <MatchedText text={props.channel.name} query={props.query} />
                </span>
                <Show when={props.channel.rendered_description !== ""}>
                    <RenderedText
                        class="search-result-detail"
                        html={props.channel.rendered_description}
                    />
                </Show>
            </span>
            <Show when={subscriber_count() > 0}>
                <span class="search-result-aside">
                    <UsersIcon class="search-result-aside-icon" />
                    <span aria-hidden="true">{intl.formatNumber(subscriber_count())}</span>
                    <span class="visually-hidden">
                        {$t(
                            {
                                defaultMessage:
                                    "{count, plural, =0 {No subscribers} =1 {1 subscriber} other {# subscribers}}",
                            },
                            {count: subscriber_count()},
                        )}
                    </span>
                </span>
            </Show>
        </>
    );
}

type PersonDestination = Extract<SearchDestination, {kind: "person"}>;

const person_details: Record<PersonDestination["operator"], () => string> = {
    dm: () => $t({defaultMessage: "Direct messages"}),
    "dm-including": () => $t({defaultMessage: "Direct messages including them"}),
    sender: () => $t({defaultMessage: "Messages sent"}),
    mentions: () => $t({defaultMessage: "Messages mentioning them"}),
};

function PersonResult(props: {person: PersonDestination; query: string}): JSX.Element {
    const {state} = use_app();
    const is_me = (): boolean => props.person.user_id === state.current_user_id;
    return (
        <>
            <UserPicture class="search-result-picture" user_id={props.person.user_id} />
            <span class="search-result-text">
                <span dir="auto" class="search-result-name">
                    <Show
                        when={state.users[props.person.user_id]}
                        fallback={$t({defaultMessage: "Unknown user"})}
                    >
                        {(user) => (
                            <>
                                <MatchedText text={user().full_name} query={props.query} />
                                <PersonNameMarks user={user()} />
                            </>
                        )}
                    </Show>
                </span>
                <span class="search-result-detail">
                    {is_me() && props.person.operator === "sender"
                        ? $t({defaultMessage: "Messages you sent"})
                        : person_details[props.person.operator]()}
                </span>
            </span>
        </>
    );
}

export function SearchResultRow(props: {
    search_string: string;
    typed: TypedText;
    // What the names are matched against.
    query: string;
    context: NarrowTermContext;
    topic_timestamp: (channel_id: number, topic: string) => number | undefined;
}): JSX.Element {
    const {state} = use_app();
    const destination = createMemo(() =>
        search_destination(props.search_string, props.context, props.typed),
    );
    // Undefined for a channel that the user cannot see.
    const channel = createMemo((): ChannelInfo | undefined => {
        const place = destination();
        return place === undefined || place.kind === "person"
            ? undefined
            : find_channel(state, place.channel_id);
    });
    const topic = (): string | undefined => {
        const place = destination();
        return place?.kind === "topic" ? place.topic : undefined;
    };
    const person = (): PersonDestination | undefined => {
        const place = destination();
        return place?.kind === "person" ? place : undefined;
    };
    // A search for text, with no pills.
    const free_text = (): string | undefined => {
        const [only, ...rest] = parse_search_string(props.search_string);
        return only?.operator === "search" && rest.length === 0 ? only.operand : undefined;
    };
    return (
        <Switch
            fallback={
                <SearchSuggestionItem
                    search_string={props.search_string}
                    typed={props.typed}
                    context={props.context}
                />
            }
        >
            <Match when={channel()}>
                {(info) => (
                    <Show
                        when={topic() !== undefined}
                        fallback={<ChannelResult channel={info()} query={props.query} />}
                    >
                        <TopicResult
                            channel={info()}
                            topic={topic() ?? ""}
                            query={props.query}
                            last_timestamp={props.topic_timestamp(info().stream_id, topic() ?? "")}
                        />
                    </Show>
                )}
            </Match>
            <Match when={person()}>
                {(info) => <PersonResult person={info()} query={props.query} />}
            </Match>
            <Match when={free_text() !== undefined}>
                <span class="search-result-tile">
                    <SearchIcon class="search-result-tile-icon" />
                </span>
                <span class="search-result-text">
                    <span class="search-result-name">
                        {$t(
                            {defaultMessage: "Search all messages for “{query}”"},
                            {query: free_text() ?? ""},
                        )}
                    </span>
                </span>
            </Match>
        </Switch>
    );
}
