// The left sidebar: Combined feed, then the subscribed channels, with
// the topics of the current channel. Its structure follows zulip/zulip's
// web/templates/left_sidebar.hbs and web/src/stream_list.ts.

import type {JSX} from "@solidjs/web";
import {For, Show, createEffect, createMemo, createSignal, createUniqueId} from "solid-js";

import {$t} from "../i18n.ts";
import {AllMessagesIcon, ChannelIcon, ChevronDownIcon} from "../icons.tsx";
import type {Narrow} from "../narrow_url.ts";
import {narrow_to_hash} from "../narrow_url.ts";
import {
    SidebarPopoverButton,
    open_sidebar_popover_at_pointer,
} from "../popovers/sidebar_popover_buttons.tsx";
import {use_app} from "../state/app_context.ts";
import {make_narrow_url_context} from "../state/narrow_url_context.ts";
import type {Channel} from "../state/types.ts";

import {sort_channel_sections} from "./channel_sort.ts";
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
                <ChevronDownIcon class="left-sidebar-section-chevron" />
                <span class="left-sidebar-title">{props.title}</span>
            </button>
        </h2>
    );
}

function TopicName(props: {topic: string}): JSX.Element {
    const {state} = use_app();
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
                        {state.realm.realm_empty_topic_display_name}
                    </span>
                }
            >
                <span class="topic-name">{bare_name()}</span>
            </Show>
        </>
    );
}

// Takes the current narrow, or undefined in a view that is not a
// narrow, where nothing is highlighted.
export function LeftSidebar(props: {narrow: Narrow | undefined}): JSX.Element {
    const {state} = use_app();
    const url_context = make_narrow_url_context(state);

    const counts = createMemo((): UnreadCounts => get_unread_counts(state));
    const sections = createMemo(() => sort_channel_sections(Object.values(state.channels)));
    const current_channel_id = createMemo(() =>
        props.narrow?.kind === "channel" || props.narrow?.kind === "topic"
            ? props.narrow.channel_id
            : undefined,
    );
    const current_topic = createMemo(() =>
        props.narrow?.kind === "topic" ? props.narrow.topic : undefined,
    );
    const is_combined_feed = (): boolean => props.narrow?.kind === "combined_feed";
    const is_channel_view = (channel_id: number): boolean =>
        props.narrow?.kind === "channel" && props.narrow.channel_id === channel_id;

    const topic_items = createMemo((): TopicListItem[] => {
        const channel_id = current_channel_id();
        if (channel_id === undefined) {
            return [];
        }
        return get_topic_list(state.topics[channel_id] ?? [], current_topic(), (topic) =>
            topic_unread_count(counts(), channel_id, topic),
        );
    });

    const [views_collapsed, set_views_collapsed] = createSignal(false);
    const views_list_id = createUniqueId();

    function TopicList(topic_list_props: {channel_id: number}): JSX.Element {
        const topic_target = (
            topic: string,
        ): {kind: "topic"; channel_id: number; topic: string} => ({
            kind: "topic",
            channel_id: topic_list_props.channel_id,
            topic,
        });
        return (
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
                                        channel_id: topic_list_props.channel_id,
                                        topic: item().topic,
                                    },
                                    url_context,
                                )}
                                aria-current={item().is_active ? "page" : undefined}
                                onContextMenu={(event) => {
                                    open_sidebar_popover_at_pointer(
                                        topic_target(item().topic),
                                        event,
                                    );
                                }}
                            >
                                <TopicName topic={item().topic} />
                                <UnreadCount count={item().unread_count} />
                            </a>
                            <SidebarPopoverButton target={topic_target(item().topic)} />
                        </li>
                    )}
                </For>
            </ul>
        );
    }

    function ChannelSection(section_props: {title: string; channels: Channel[]}): JSX.Element {
        const [collapsed, set_collapsed] = createSignal(false);
        const list_id = createUniqueId();
        // A collapsed section still shows the current channel, as in
        // Zulip.
        const visible_channels = createMemo(() =>
            collapsed()
                ? section_props.channels.filter(
                      (channel) => channel.stream_id === current_channel_id(),
                  )
                : section_props.channels,
        );
        return (
            <section class="left-sidebar-section">
                <SectionHeader
                    title={section_props.title}
                    collapsed={collapsed()}
                    list_id={list_id}
                    on_toggle={() => set_collapsed((value) => !value)}
                />
                <ul id={list_id} class="left-sidebar-list">
                    <For each={visible_channels()}>
                        {(channel) => (
                            <li
                                class={[
                                    "left-sidebar-item",
                                    "channel-item",
                                    {
                                        "is-active": is_channel_view(channel.stream_id),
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
                                        is_channel_view(channel.stream_id) ? "page" : undefined
                                    }
                                    onContextMenu={(event) => {
                                        open_sidebar_popover_at_pointer(
                                            {kind: "channel", channel_id: channel.stream_id},
                                            event,
                                        );
                                    }}
                                >
                                    <ChannelIcon class="channel-icon" channel={channel} />
                                    <span class="row-name">{channel.name}</span>
                                    <UnreadCount
                                        count={channel_unread_count(counts(), channel.stream_id)}
                                    />
                                </a>
                                <SidebarPopoverButton
                                    target={{kind: "channel", channel_id: channel.stream_id}}
                                />
                                <Show
                                    when={
                                        channel.stream_id === current_channel_id() &&
                                        topic_items().length > 0
                                    }
                                >
                                    <TopicList channel_id={channel.stream_id} />
                                </Show>
                            </li>
                        )}
                    </For>
                </ul>
            </section>
        );
    }

    return (
        <div class="left-sidebar">
            <section class="left-sidebar-section">
                <SectionHeader
                    title={$t({defaultMessage: "Views"})}
                    collapsed={views_collapsed()}
                    list_id={views_list_id}
                    on_toggle={() => set_views_collapsed((collapsed) => !collapsed)}
                />
                <ul id={views_list_id} class="left-sidebar-list" hidden={views_collapsed()}>
                    <li class={["left-sidebar-item", {"is-active": is_combined_feed()}]}>
                        <a
                            class="left-sidebar-row view-row"
                            href={narrow_to_hash({kind: "combined_feed"}, url_context)}
                            aria-current={is_combined_feed() ? "page" : undefined}
                        >
                            <AllMessagesIcon class="view-icon" />
                            <span class="row-name">{$t({defaultMessage: "Combined feed"})}</span>
                            <UnreadCount count={combined_feed_unread_count(counts(), state)} />
                        </a>
                    </li>
                </ul>
            </section>
            {/* As in Zulip, an empty section is not shown, and the other
                channels are "Other" when there are pinned channels. */}
            <Show when={sections().pinned.length > 0}>
                <ChannelSection
                    title={$t({defaultMessage: "Pinned channels"})}
                    channels={sections().pinned}
                />
            </Show>
            <Show when={sections().normal.length > 0}>
                <ChannelSection
                    title={
                        sections().pinned.length > 0
                            ? $t({defaultMessage: "Other"})
                            : $t({defaultMessage: "Channels"})
                    }
                    channels={sections().normal}
                />
            </Show>
        </div>
    );
}
