import type {JSX} from "@solidjs/web";
import {For, Match, Show, Switch, createMemo} from "solid-js";

import {$t, intl} from "../i18n.ts";
import {ChannelIcon, DirectMessageIcon, HashtagIcon} from "../icons.tsx";
import type {Narrow} from "../narrow_url.ts";
import {narrow_to_hash, sorted_other_user_ids} from "../narrow_url.ts";
import {get_recipient_names, is_conversation_with_self} from "../people.ts";
import {highlighted_topic_parts} from "../search/search_highlight.ts";
import {use_app} from "../state/app_context.ts";
import {make_narrow_url_context} from "../state/narrow_url_context.ts";
import type {ChannelMessage, DirectMessage, Message} from "../state/types.ts";

import {RecipientHeaderButtons} from "./recipient_header_buttons.tsx";
import {format_recipient_date} from "./time_format.ts";
import "./recipient_header.css";

type HeaderProps = {
    // The block's first message.
    message: Message;
    // The narrow the feed shows.
    narrow: Narrow;
    // Whether the previous block ends on the same day, which hides
    // the date.
    date_unchanged: boolean;
    year_changed: boolean;
    now: Date;
    // For a search, the topic as HTML with the server's highlights.
    match_topic?: string | undefined;
};

function HeaderDate(props: {
    timestamp: number;
    date_unchanged: boolean;
    year_changed: boolean;
    now: Date;
}): JSX.Element {
    const date = createMemo(() =>
        format_recipient_date(props.timestamp, props.now, props.year_changed),
    );
    return (
        <span
            class={[
                "recipient-header-date",
                {"recipient-header-date-unchanged": props.date_unchanged},
            ]}
            title={date().title}
        >
            {date().text}
        </span>
    );
}

function ChannelHeader(
    props: Omit<HeaderProps, "message"> & {message: ChannelMessage},
): JSX.Element {
    const {state} = use_app();
    const channel = createMemo(() => state.channels[props.message.stream_id]);
    const channel_url = createMemo(() =>
        narrow_to_hash(
            {kind: "channel", channel_id: props.message.stream_id},
            make_narrow_url_context(state),
        ),
    );
    const topic_url = createMemo(() =>
        narrow_to_hash(
            {kind: "topic", channel_id: props.message.stream_id, topic: props.message.topic},
            make_narrow_url_context(state),
        ),
    );
    return (
        <div
            class="recipient-header recipient-header-channel"
            style={{"--color-recipient-channel": channel()?.color}}
        >
            {/* The header's tint names the channel, so only views that
                mix channels also name it in words. */}
            <Show when={props.narrow.kind !== "channel" && props.narrow.kind !== "topic"}>
                <a class="recipient-header-channel-name" href={channel_url()}>
                    <Show
                        when={channel()}
                        fallback={<HashtagIcon class="recipient-header-channel-icon" />}
                    >
                        {(channel) => (
                            <ChannelIcon
                                class="recipient-header-channel-icon"
                                channel={channel()}
                            />
                        )}
                    </Show>
                    <span class="recipient-header-channel-label">
                        {channel()?.name ?? $t({defaultMessage: "Unknown channel"})}
                    </span>
                </a>
                <span class="recipient-header-divider" aria-hidden="true" />
            </Show>
            <a
                class={[
                    "recipient-header-topic",
                    {"recipient-header-topic-empty": props.message.topic === ""},
                ]}
                href={topic_url()}
            >
                <Show
                    when={props.message.topic !== "" && props.match_topic}
                    fallback={
                        props.message.topic === ""
                            ? state.realm.realm_empty_topic_display_name
                            : props.message.topic
                    }
                >
                    {(match_topic) => (
                        <For each={highlighted_topic_parts(match_topic())}>
                            {(part) => (
                                <Show when={part.highlight} fallback={part.text}>
                                    <span class="highlight">{part.text}</span>
                                </Show>
                            )}
                        </For>
                    )}
                </Show>
            </a>
            <RecipientHeaderButtons message={props.message} />
            <HeaderDate
                timestamp={props.message.timestamp}
                date_unchanged={props.date_unchanged}
                year_changed={props.year_changed}
                now={props.now}
            />
        </div>
    );
}

function DirectMessageHeader(
    props: Omit<HeaderProps, "message"> & {message: DirectMessage},
): JSX.Element {
    const {state} = use_app();
    const label = createMemo(() => {
        if (is_conversation_with_self(props.message.recipient_ids, state)) {
            return $t({defaultMessage: "Messages with yourself"});
        }
        // Zulip joins these names with commas, after "You and".
        const names = intl.formatList(get_recipient_names(props.message.recipient_ids, state), {
            style: "long",
            type: "unit",
        });
        return $t({defaultMessage: "You and {recipients}"}, {recipients: names});
    });
    const url = createMemo(() =>
        narrow_to_hash(
            {
                kind: "dm",
                user_ids: sorted_other_user_ids(props.message.recipient_ids, state.current_user_id),
            },
            make_narrow_url_context(state),
        ),
    );
    return (
        <div class="recipient-header recipient-header-dm">
            <DirectMessageIcon class="recipient-header-dm-icon" />
            <a class="recipient-header-dm-label" href={url()}>
                {label()}
            </a>
            <HeaderDate
                timestamp={props.message.timestamp}
                date_unchanged={props.date_unchanged}
                year_changed={props.year_changed}
                now={props.now}
            />
        </div>
    );
}

// The header above a block of messages to one conversation: the
// topic tinted in its channel's color, or the people in a direct
// message conversation, with the date on the right.
export function RecipientHeader(props: HeaderProps): JSX.Element {
    return (
        <Switch>
            <Match when={props.message.type === "stream" ? props.message : undefined}>
                {(message) => (
                    <ChannelHeader
                        message={message()}
                        narrow={props.narrow}
                        date_unchanged={props.date_unchanged}
                        year_changed={props.year_changed}
                        now={props.now}
                        match_topic={props.match_topic}
                    />
                )}
            </Match>
            <Match when={props.message.type === "private" ? props.message : undefined}>
                {(message) => (
                    <DirectMessageHeader
                        message={message()}
                        narrow={props.narrow}
                        date_unchanged={props.date_unchanged}
                        year_changed={props.year_changed}
                        now={props.now}
                    />
                )}
            </Match>
        </Switch>
    );
}
