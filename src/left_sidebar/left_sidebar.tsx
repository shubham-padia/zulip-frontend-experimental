// The left sidebar: Combined feed, then the subscribed channels, with
// the topics of the current channel. Its structure follows zulip/zulip's
// web/templates/left_sidebar.hbs and web/src/stream_list.ts.

import type {JSX} from "@solidjs/web";
import {For, Show, createEffect, createMemo, createSignal, createUniqueId} from "solid-js";

import {$t} from "../i18n.ts";
import type {Narrow, NarrowUrlContext} from "../narrow_url.ts";
import {narrow_to_hash} from "../narrow_url.ts";
import {use_app} from "../state/app_context.ts";
import type {Channel} from "../state/types.ts";

import {sort_channels} from "./channel_sort.ts";
import {AllMessagesIcon, GlobeIcon, HashtagIcon, HeadingTriangleIcon, LockIcon} from "./icons.tsx";
import "./left_sidebar.css";
import {get_topic_list} from "./topic_list_data.ts";
import type {TopicListItem} from "./topic_list_data.ts";
import type {UnreadCounts} from "./unread_counts.ts";
import {
    channel_unread_count,
    combined_feed_unread_count,
    get_unread_counts,
    topic_unread_count,
} from "./unread_counts.ts";

// Zulip marks a resolved topic by prefixing its name with this.
const RESOLVED_TOPIC_PREFIX = "✔ ";

function UnreadCount(props: {count: number}): JSX.Element {
    let element: HTMLSpanElement | undefined;
    // A live change to a count pops the number, so that the change
    // catches the eye. The first render does not pop.
    createEffect(
        () => props.count,
        (count, previous) => {
            if (
                element === undefined ||
                previous === undefined ||
                count === previous ||
                count === 0
            ) {
                return;
            }
            element.classList.remove("unread-count-pop");
            // Reading the layout restarts the animation if the count
            // changes again while it plays.
            element.getBoundingClientRect();
            element.classList.add("unread-count-pop");
        },
    );
    return (
        <span
            ref={(el) => {
                element = el;
            }}
            class="unread-count"
            onAnimationEnd={(event) => {
                event.currentTarget.classList.remove("unread-count-pop");
            }}
        >
            {props.count > 0 ? props.count : ""}
        </span>
    );
}

function SectionHeader(props: {
    title: string;
    collapsed: boolean;
    list_id: string;
    on_toggle: () => void;
}): JSX.Element {
    return (
        <h2 class="left-sidebar-section-header">
            <button
                type="button"
                class="left-sidebar-section-toggle"
                aria-expanded={props.collapsed ? "false" : "true"}
                aria-controls={props.list_id}
                onClick={() => {
                    props.on_toggle();
                }}
            >
                <HeadingTriangleIcon class="left-sidebar-section-chevron" />
                <span class="left-sidebar-title">{props.title}</span>
            </button>
        </h2>
    );
}

function ChannelIcon(props: {channel: Channel}): JSX.Element {
    return (
        <Show
            when={props.channel.invite_only}
            fallback={
                <Show
                    when={props.channel.is_web_public}
                    fallback={<HashtagIcon class="channel-icon channel-icon-public" />}
                >
                    <GlobeIcon class="channel-icon channel-icon-web-public" />
                </Show>
            }
        >
            <LockIcon class="channel-icon channel-icon-private" />
        </Show>
    );
}

function TopicName(props: {topic: string}): JSX.Element {
    const is_resolved = (): boolean => props.topic.startsWith(RESOLVED_TOPIC_PREFIX);
    const bare_name = (): string =>
        is_resolved() ? props.topic.slice(RESOLVED_TOPIC_PREFIX.length) : props.topic;
    return (
        <>
            <Show when={is_resolved()}>
                <span class="topic-resolved-check" aria-hidden="true">
                    ✔
                </span>
            </Show>
            <Show
                when={bare_name() !== ""}
                fallback={
                    <span class="topic-name topic-name-empty">
                        {$t({defaultMessage: "general chat"})}
                    </span>
                }
            >
                <span class="topic-name">{bare_name()}</span>
            </Show>
        </>
    );
}

export function LeftSidebar(props: {narrow: Narrow}): JSX.Element {
    const {state} = use_app();

    const url_context: NarrowUrlContext = {
        channel_name: (channel_id) => state.channels[channel_id]?.name,
        channel_id_by_name: (name) =>
            Object.values(state.channels).find((channel) => channel.name === name)?.stream_id,
        user_full_name: (user_id) => state.users[user_id]?.full_name,
        get current_user_id() {
            return state.current_user_id;
        },
    };

    const counts = createMemo((): UnreadCounts => get_unread_counts(state));
    const channels = createMemo(() => sort_channels(Object.values(state.channels)));
    const current_channel_id = createMemo(() =>
        props.narrow.kind === "channel" || props.narrow.kind === "topic"
            ? props.narrow.channel_id
            : undefined,
    );
    const current_topic = createMemo(() =>
        props.narrow.kind === "topic" ? props.narrow.topic : undefined,
    );

    const [views_collapsed, set_views_collapsed] = createSignal(false);
    const [channels_collapsed, set_channels_collapsed] = createSignal(false);
    const views_list_id = createUniqueId();
    const channels_list_id = createUniqueId();

    // A collapsed Channels section still shows the current channel, as
    // in Zulip.
    const visible_channels = createMemo(() =>
        channels_collapsed()
            ? channels().filter((channel) => channel.stream_id === current_channel_id())
            : channels(),
    );

    const topic_items = createMemo((): TopicListItem[] => {
        const channel_id = current_channel_id();
        if (channel_id === undefined) {
            return [];
        }
        return get_topic_list(state.topics[channel_id] ?? [], current_topic(), (topic) =>
            topic_unread_count(counts(), channel_id, topic),
        );
    });

    return (
        <nav class="left-sidebar" aria-label={$t({defaultMessage: "Views and channels"})}>
            <section class="left-sidebar-section">
                <SectionHeader
                    title={$t({defaultMessage: "Views"})}
                    collapsed={views_collapsed()}
                    list_id={views_list_id}
                    on_toggle={() => set_views_collapsed((collapsed) => !collapsed)}
                />
                <ul id={views_list_id} class="left-sidebar-list" hidden={views_collapsed()}>
                    <li
                        class={[
                            "left-sidebar-item",
                            {"is-active": props.narrow.kind === "combined_feed"},
                        ]}
                    >
                        <a
                            class="left-sidebar-row view-row"
                            href={narrow_to_hash({kind: "combined_feed"}, url_context)}
                            aria-current={
                                props.narrow.kind === "combined_feed" ? "page" : undefined
                            }
                        >
                            <AllMessagesIcon class="view-icon" />
                            <span class="row-name">{$t({defaultMessage: "Combined feed"})}</span>
                            <UnreadCount
                                count={combined_feed_unread_count(counts(), state.channels)}
                            />
                        </a>
                    </li>
                </ul>
            </section>
            <section class="left-sidebar-section">
                <SectionHeader
                    title={$t({defaultMessage: "Channels"})}
                    collapsed={channels_collapsed()}
                    list_id={channels_list_id}
                    on_toggle={() => set_channels_collapsed((collapsed) => !collapsed)}
                />
                <ul id={channels_list_id} class="left-sidebar-list">
                    <For each={visible_channels()}>
                        {(channel) => (
                            <li
                                class={[
                                    "left-sidebar-item",
                                    "channel-item",
                                    {
                                        "is-active":
                                            props.narrow.kind === "channel" &&
                                            channel.stream_id === current_channel_id(),
                                        "is-muted": channel.is_muted,
                                    },
                                ]}
                                style={{"--color-sidebar-channel": channel.color}}
                            >
                                <a
                                    class="left-sidebar-row channel-row"
                                    href={narrow_to_hash(
                                        {kind: "channel", channel_id: channel.stream_id},
                                        url_context,
                                    )}
                                    aria-current={
                                        props.narrow.kind === "channel" &&
                                        channel.stream_id === current_channel_id()
                                            ? "page"
                                            : undefined
                                    }
                                >
                                    <ChannelIcon channel={channel} />
                                    <span class="row-name">{channel.name}</span>
                                    <UnreadCount
                                        count={channel_unread_count(counts(), channel.stream_id)}
                                    />
                                </a>
                                <Show
                                    when={
                                        channel.stream_id === current_channel_id() &&
                                        topic_items().length > 0
                                    }
                                >
                                    <ul class="topic-list">
                                        <For each={topic_items()} keyed={(item) => item.topic}>
                                            {(item) => (
                                                <li
                                                    class={[
                                                        "left-sidebar-item",
                                                        "topic-item",
                                                        {"is-active": item().is_active},
                                                    ]}
                                                >
                                                    <a
                                                        class="left-sidebar-row topic-row"
                                                        href={narrow_to_hash(
                                                            {
                                                                kind: "topic",
                                                                channel_id: channel.stream_id,
                                                                topic: item().topic,
                                                            },
                                                            url_context,
                                                        )}
                                                        aria-current={
                                                            item().is_active ? "page" : undefined
                                                        }
                                                    >
                                                        <TopicName topic={item().topic} />
                                                        <UnreadCount count={item().unread_count} />
                                                    </a>
                                                </li>
                                            )}
                                        </For>
                                    </ul>
                                </Show>
                            </li>
                        )}
                    </For>
                </ul>
            </section>
        </nav>
    );
}
