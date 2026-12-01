// The topics of the current channel in the left sidebar, as Zulip's
// web/src/topic_list.ts (Apache-2.0).

import type {JSX} from "@solidjs/web";
import {For, Show} from "solid-js";

import {vivid_channel_color} from "../channel_color.ts";
import {$t} from "../i18n.ts";
import {FollowIcon} from "../icons.tsx";
import {narrow_to_hash} from "../narrow_url.ts";
import {
    SidebarPopoverButton,
    open_sidebar_popover_at_pointer,
} from "../popovers/sidebar_popover_buttons.tsx";
import {use_app} from "../state/app_context.ts";
import {make_narrow_url_context} from "../state/narrow_url_context.ts";
import type {Channel} from "../state/types.ts";

import {TopicName, UnreadCount, UnreadMentionMarker} from "./sidebar_row_parts.tsx";
import type {TopicList as TopicListData, TopicListItem} from "./topic_list_data.ts";

export type TopicMenuTarget = {channel_id: number; topic: string};

// Where the topic actions menu plugs in: the button at the end of a
// topic row, and what a right click on the row does. By default,
// these open the left sidebar's topic popover.
export type TopicMenuHook = {
    Button: (props: {target: TopicMenuTarget}) => JSX.Element;
    open_at_pointer: (target: TopicMenuTarget, event: MouseEvent) => void;
};

export const sidebar_topic_menu: TopicMenuHook = {
    Button: (props) => <SidebarPopoverButton target={{kind: "topic", ...props.target}} />,
    open_at_pointer(target, event) {
        open_sidebar_popover_at_pointer({kind: "topic", ...target}, event);
    },
};

// Whether a topic reads faded: a muted topic, or, in a muted
// channel, one that is not unmuted or followed.
function is_faded(item: TopicListItem, channel: Channel): boolean {
    return item.is_muted || (channel.is_muted && !item.is_unmuted_or_followed);
}

// As in Zulip, a topic shows the "@" of an unread mention, or else
// whether the user follows it.
function TopicMarker(props: {item: TopicListItem}): JSX.Element {
    return (
        <Show
            when={props.item.contains_unread_mention}
            fallback={
                <Show when={props.item.is_followed}>
                    <span
                        class="topic-followed-marker"
                        title={$t({defaultMessage: "You follow this topic."})}
                        aria-label={$t({defaultMessage: "You follow this topic."})}
                        role="img"
                    >
                        <FollowIcon class="topic-followed-icon" />
                    </span>
                </Show>
            }
        >
            <UnreadMentionMarker />
        </Show>
    );
}

export function TopicList(topic_list_props: {
    channel: Channel;
    list: TopicListData;
    show_all: boolean;
    on_toggle_show_all: () => void;
    topic_menu: TopicMenuHook;
}): JSX.Element {
    const {state} = use_app();
    const url_context = make_narrow_url_context(state);
    const topic_target = (topic: string): TopicMenuTarget => ({
        channel_id: topic_list_props.channel.stream_id,
        topic,
    });
    return (
        <ul
            class="topic-list"
            style={{
                "--color-sidebar-channel": vivid_channel_color(topic_list_props.channel.color),
            }}
        >
            <For each={topic_list_props.list.items} keyed={(item) => item.topic}>
                {(item) => (
                    <li
                        class={[
                            "left-sidebar-item",
                            "topic-item",
                            {
                                "is-active": item().is_active,
                                "has-unread": item().unread_count > 0,
                                "is-muted": is_faded(item(), topic_list_props.channel),
                            },
                        ]}
                    >
                        <a
                            class="left-sidebar-row topic-row"
                            href={narrow_to_hash(
                                {
                                    kind: "topic",
                                    channel_id: topic_list_props.channel.stream_id,
                                    topic: item().topic,
                                },
                                url_context,
                            )}
                            aria-current={item().is_active ? "page" : undefined}
                            onContextMenu={(event) => {
                                topic_list_props.topic_menu.open_at_pointer(
                                    topic_target(item().topic),
                                    event,
                                );
                            }}
                        >
                            <TopicName topic={item().topic} />
                            <TopicMarker item={item()} />
                            <UnreadCount count={item().unread_count} />
                        </a>
                        <topic_list_props.topic_menu.Button target={topic_target(item().topic)} />
                    </li>
                )}
            </For>
            <Show when={topic_list_props.list.has_more || topic_list_props.show_all}>
                <li class="left-sidebar-item topic-item">
                    <button
                        type="button"
                        class="left-sidebar-row topic-row left-sidebar-more-row"
                        aria-expanded={topic_list_props.show_all ? "true" : "false"}
                        onClick={() => {
                            topic_list_props.on_toggle_show_all();
                        }}
                    >
                        <span class="row-name">
                            {topic_list_props.show_all
                                ? $t({defaultMessage: "Show fewer topics"})
                                : $t({defaultMessage: "Show all topics"})}
                        </span>
                        <Show when={!topic_list_props.show_all}>
                            <Show when={topic_list_props.list.more_has_unread_mention}>
                                <UnreadMentionMarker />
                            </Show>
                            <UnreadCount
                                count={topic_list_props.list.more_unread_count}
                                quiet={topic_list_props.list.more_unread_count_muted}
                            />
                        </Show>
                    </button>
                </li>
            </Show>
        </ul>
    );
}
