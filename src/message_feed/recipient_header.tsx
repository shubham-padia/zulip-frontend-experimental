import type {JSX} from "@solidjs/web";
import {Match, Show, Switch, createMemo} from "solid-js";

import {$t} from "../i18n.ts";
import type {Narrow, NarrowUrlContext} from "../narrow_url.ts";
import {narrow_to_hash, sorted_other_user_ids} from "../narrow_url.ts";
import {use_app} from "../state/app_context.ts";
import type {AppState, ChannelMessage, DirectMessage, Message} from "../state/types.ts";

import {format_recipient_date} from "./time_format.ts";
import "./recipient_header.css";

export function narrow_url_context(state: AppState): NarrowUrlContext {
    return {
        channel_name: (channel_id) => state.channels[channel_id]?.name,
        channel_id_by_name: (name) =>
            Object.values(state.channels).find((channel) => channel.name === name)?.stream_id,
        user_full_name: (user_id) => state.users[user_id]?.full_name,
        current_user_id: state.current_user_id,
    };
}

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
            narrow_url_context(state),
        ),
    );
    const topic_url = createMemo(() =>
        narrow_to_hash(
            {kind: "topic", channel_id: props.message.stream_id, topic: props.message.topic},
            narrow_url_context(state),
        ),
    );
    return (
        <div
            class="recipient-header recipient-header-channel"
            style={{"--color-recipient-channel": channel()?.color}}
        >
            {/* The header's tint names the channel, so only the combined
                feed, which mixes channels, also names it in words. */}
            <Show when={props.narrow.kind === "combined_feed"}>
                <a class="recipient-header-channel-name" href={channel_url()}>
                    {channel()?.name ?? $t({defaultMessage: "Unknown channel"})}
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
                {props.message.topic === ""
                    ? $t({defaultMessage: "general chat"})
                    : props.message.topic}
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

function DirectMessageHeader(
    props: Omit<HeaderProps, "message"> & {message: DirectMessage},
): JSX.Element {
    const {state} = use_app();
    const other_user_ids = createMemo(() =>
        props.message.recipient_ids.filter((user_id) => user_id !== state.current_user_id),
    );
    const label = createMemo(() => {
        if (other_user_ids().length === 0) {
            return $t({defaultMessage: "Messages with yourself"});
        }
        const names = other_user_ids()
            .map(
                (user_id) =>
                    state.users[user_id]?.full_name ?? $t({defaultMessage: "Unknown user"}),
            )
            .toSorted((a, b) => a.localeCompare(b));
        return $t({defaultMessage: "You and {recipients}"}, {recipients: names.join(", ")});
    });
    const url = createMemo(() =>
        narrow_to_hash(
            {
                kind: "dm",
                user_ids: sorted_other_user_ids(props.message.recipient_ids, state.current_user_id),
            },
            narrow_url_context(state),
        ),
    );
    return (
        <div class="recipient-header recipient-header-dm">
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
