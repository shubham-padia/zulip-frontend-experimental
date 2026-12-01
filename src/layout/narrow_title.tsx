import "./narrow_title.css";

import type {JSX} from "@solidjs/web";
import {Match, Show, Switch, createMemo} from "solid-js";

import {$t, intl} from "../i18n.ts";
import {
    AllMessagesIcon,
    ChannelIcon,
    ChevronRightIcon,
    DirectMessageIcon,
    HashtagIcon,
    SearchIcon,
} from "../icons.tsx";
import {combined_feed_unread_count, get_unread_counts} from "../left_sidebar/unread_counts.ts";
import type {Narrow} from "../narrow_url.ts";
import {get_recipient_names, is_conversation_with_self} from "../people.ts";
import {postprocess_content} from "../rendered_markdown/postprocess_content.ts";
import {filter_title, search_query} from "../search/filter_narrow_text.ts";
import {use_app} from "../state/app_context.ts";
import type {AppState} from "../state/types.ts";

// The names of a direct message conversation's other participants,
// as in the Zulip web app's navbar.
export function direct_message_title(user_ids: number[], state: AppState): string {
    if (is_conversation_with_self(user_ids, state)) {
        return $t({defaultMessage: "Messages with yourself"});
    }
    return intl.formatList(get_recipient_names(user_ids, state));
}

// The browser tab's title, in the Zulip web app's format, such as
// "(3) #Verona > castle - Zulip Dev - Zulip". The web app builds it
// by concatenation too, so translations keep its shape. As in its
// narrow_title.redraw_title, the count is the unread messages of the
// combined feed, which is what Zulip counts with the default
// desktop_icon_count_display setting.
export function narrow_document_title(narrow: Narrow | undefined, state: AppState): string {
    const unread_count = combined_feed_unread_count(get_unread_counts(state), state);
    const prefix = unread_count > 0 ? `(${unread_count}) ` : "";
    const suffix = `${state.realm.realm_name} - Zulip`;
    if (narrow === undefined) {
        return prefix + suffix;
    }
    return `${prefix}${narrow_tab_title(narrow, state)} - ${suffix}`;
}

function narrow_tab_title(narrow: Narrow, state: AppState): string {
    switch (narrow.kind) {
        case "combined_feed":
            return $t({defaultMessage: "Combined feed"});
        case "channel":
        case "topic": {
            const channel = state.channels[narrow.channel_id];
            if (channel === undefined) {
                return $t({defaultMessage: "Unknown channel"});
            }
            if (narrow.kind === "channel") {
                return `#${channel.name}`;
            }
            const topic =
                narrow.topic === "" ? state.realm.realm_empty_topic_display_name : narrow.topic;
            return `#${channel.name} > ${topic}`;
        }
        case "filter":
            return filter_title(narrow.terms, state) ?? $t({defaultMessage: "Search results"});
    }
    // Unlike the navbar, the web app's tab title names the current
    // user in a conversation with themselves.
    return intl.formatList(get_recipient_names(narrow.user_ids, state));
}

function ChannelTitle(props: {channel_id: number; topic: string | undefined}): JSX.Element {
    const {state} = use_app();
    const channel = createMemo(() => state.channels[props.channel_id]);
    return (
        <Show
            when={channel()}
            fallback={
                <>
                    <span class="narrow-title-icon">
                        <HashtagIcon class="app-icon" />
                    </span>
                    <h1 class="narrow-title-name">{$t({defaultMessage: "Unknown channel"})}</h1>
                    <Show when={props.topic === undefined}>
                        <p class="narrow-title-description">
                            {$t({defaultMessage: "This channel does not exist or is private."})}
                        </p>
                    </Show>
                </>
            }
        >
            {(channel) => (
                <>
                    <span class="narrow-title-icon" style={{color: channel().color}}>
                        <ChannelIcon class="app-icon" channel={channel()} />
                    </span>
                    <Show
                        when={props.topic !== undefined}
                        fallback={
                            <h1 class="narrow-title-name narrow-title-channel-name">
                                {channel().name}
                            </h1>
                        }
                    >
                        <h1 class="narrow-title-name">
                            <span class="narrow-title-channel-name">{channel().name}</span>
                            <span class="narrow-title-separator">
                                <ChevronRightIcon class="app-icon" />
                            </span>
                            <Show
                                when={props.topic !== ""}
                                fallback={
                                    <span class="narrow-title-empty-topic">
                                        {state.realm.realm_empty_topic_display_name}
                                    </span>
                                }
                            >
                                <span class="narrow-title-topic">{props.topic}</span>
                            </Show>
                        </h1>
                    </Show>
                    <Show when={channel().rendered_description !== ""}>
                        <ChannelDescription rendered_description={channel().rendered_description} />
                    </Show>
                </>
            )}
        </Show>
    );
}

// The channel's server-rendered description, on one line, as the
// web app's navbar shows it beside the channel's name. It goes
// through the same post-processing as message content, so links
// outside the app open in a new tab without access to this window.
function ChannelDescription(props: {rendered_description: string}): JSX.Element {
    const {state} = use_app();
    const element = createMemo(() => {
        const {fragment} = postprocess_content(props.rendered_description, {
            current_user_id: state.current_user_id,
            is_stream_wildcard_mentioned: false,
            is_topic_wildcard_mentioned: false,
            user_full_name: (user_id) => state.users[user_id]?.full_name,
            channel_color: (channel_id) => state.channels[channel_id]?.color,
            twenty_four_hour_time: state.user_settings.twenty_four_hour_time,
        });
        const description = document.createElement("p");
        description.className = "narrow-title-description";
        // Paragraphs run together on the one line.
        for (const [index, node] of [...fragment.childNodes].entries()) {
            if (index > 0 && node instanceof HTMLParagraphElement) {
                description.append(" ");
            }
            if (node instanceof HTMLParagraphElement) {
                description.append(...node.childNodes);
            } else {
                description.append(node);
            }
        }
        return description;
    });
    return <>{element()}</>;
}

// The navbar's title for a narrow: what the message feed shows.
export function NarrowTitle(props: {narrow: Narrow}): JSX.Element {
    const {state} = use_app();
    return (
        <div class="narrow-title">
            <Switch>
                <Match when={props.narrow.kind === "combined_feed"}>
                    <span class="narrow-title-icon">
                        <AllMessagesIcon class="app-icon" />
                    </span>
                    <h1 class="narrow-title-name">{$t({defaultMessage: "Combined feed"})}</h1>
                    <p class="narrow-title-description">
                        {$t({
                            defaultMessage:
                                "All your messages except those in muted channels and topics.",
                        })}
                    </p>
                </Match>
                <Match when={props.narrow.kind === "channel" && props.narrow}>
                    {(narrow) => (
                        <ChannelTitle channel_id={narrow().channel_id} topic={undefined} />
                    )}
                </Match>
                <Match when={props.narrow.kind === "topic" && props.narrow}>
                    {(narrow) => (
                        <ChannelTitle channel_id={narrow().channel_id} topic={narrow().topic} />
                    )}
                </Match>
                <Match when={props.narrow.kind === "dm" && props.narrow}>
                    {(narrow) => (
                        <>
                            <span class="narrow-title-icon">
                                <DirectMessageIcon class="app-icon" />
                            </span>
                            <h1 class="narrow-title-name">
                                {direct_message_title(narrow().user_ids, state)}
                            </h1>
                        </>
                    )}
                </Match>
                <Match when={props.narrow.kind === "filter" && props.narrow}>
                    {(narrow) => (
                        <>
                            <span class="narrow-title-icon">
                                <SearchIcon class="app-icon" />
                            </span>
                            <h1 class="narrow-title-name">
                                {filter_title(narrow().terms, state) ??
                                    $t({defaultMessage: "Search results"})}
                            </h1>
                            <Show
                                when={
                                    filter_title(narrow().terms, state) === undefined &&
                                    search_query(narrow().terms)
                                }
                            >
                                {(query) => (
                                    <p class="narrow-title-description">
                                        {$t({defaultMessage: "for “{query}”"}, {query: query()})}
                                    </p>
                                )}
                            </Show>
                        </>
                    )}
                </Match>
            </Switch>
        </div>
    );
}
