// A suggestion of a search, as web/templates/search_list_item.hbs of
// zulip/zulip shows it (Apache-2.0): a pill for each term, and for one
// term also what it searches for.

import type {JSX} from "@solidjs/web";
import {For, Show, createMemo} from "solid-js";

import {$t, $t_parts} from "../i18n.ts";
import {ChannelIcon} from "../icons.tsx";
import type {NarrowTermContext} from "../narrow_terms.ts";
import {parse_search_string} from "../narrow_terms.ts";
import {use_app} from "../state/app_context.ts";
import {find_channel} from "../state/channel_info.ts";
import {is_current_user_guest} from "../state/permissions.ts";
import {TopicLabel} from "../topic_label.tsx";

import {SearchPillContent} from "./search_pill.tsx";
import type {SuggestionDescription, SuggestionPart, TypedText} from "./suggestion_descriptions.ts";
import {describe_suggestion, suggestion_parts} from "./suggestion_descriptions.ts";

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
    const {state} = use_app();
    const description = (): SuggestionDescription | undefined =>
        describe_suggestion(
            props.search_string,
            props.context,
            props.typed,
            !state.is_spectator && !is_current_user_guest(state),
        );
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
