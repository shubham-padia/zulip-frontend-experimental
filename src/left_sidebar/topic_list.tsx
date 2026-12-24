// The topics of the current channel in the left sidebar, as Zulip's
// web/src/topic_list.ts (Apache-2.0).

import type {JSX} from "@solidjs/web";
import {Show} from "solid-js";

import {vivid_channel_color} from "../channel_color.ts";
import {$t} from "../i18n.ts";
import {ChevronRightIcon, navigation_icons} from "../icons.tsx";
import {narrow_permalink_hash} from "../narrow_url.ts";
import {
    SidebarPopoverButton,
    open_sidebar_popover_at_pointer,
} from "../popovers/sidebar_popover_buttons.tsx";
import {use_app} from "../state/app_context.ts";
import {make_narrow_url_context} from "../state/narrow_url_context.ts";
import type {Channel} from "../state/types.ts";
import {LazyRows} from "../views/lazy_rows.tsx";
import {visibility_policy_label} from "../views/view_menu.tsx";

import {TopicName, UnreadCount, UnreadMentionMarker} from "./sidebar_row_parts.tsx";
import type {TopicList as TopicListData, TopicListItem} from "./topic_list_data.ts";

// Whether a topic reads faded: a muted topic, or, in a muted
// channel, one that is not unmuted or followed.
function is_faded(item: TopicListItem, channel: Channel): boolean {
    return item.is_muted || (channel.is_muted && !item.is_unmuted_or_followed);
}

// As in Zulip, a topic shows the "@" of an unread mention, or else
// whether the user follows or mutes it.
function TopicMarker(props: {item: TopicListItem}): JSX.Element {
    return (
        <Show
            when={props.item.contains_unread_mention}
            fallback={
                <>
                    <Show when={props.item.is_followed}>
                        <span
                            class="topic-policy-marker"
                            data-tooltip={visibility_policy_label("followed")}
                            aria-label={visibility_policy_label("followed")}
                            role="img"
                        >
                            <navigation_icons.followed_topic class="topic-policy-icon" />
                        </span>
                    </Show>
                    <Show when={props.item.is_muted}>
                        <span
                            class="topic-policy-marker"
                            data-tooltip={visibility_policy_label("muted")}
                            aria-label={visibility_policy_label("muted")}
                            role="img"
                        >
                            <navigation_icons.muted_topic class="topic-policy-icon" />
                        </span>
                    </Show>
                </>
            }
        >
            <UnreadMentionMarker />
        </Show>
    );
}

export function TopicList(topic_list_props: {
    channel: Channel;
    list: TopicListData;
    // Zooms in to all the channel's topics. Undefined while zoomed in.
    on_show_all: (() => void) | undefined;
}): JSX.Element {
    const {state} = use_app();
    const url_context = make_narrow_url_context(state);
    const popover_target = (topic: string): {kind: "topic"; channel_id: number; topic: string} => ({
        kind: "topic",
        channel_id: topic_list_props.channel.stream_id,
        topic,
    });
    // All the topics may be too many to draw, so their rows say how
    // many there are.
    const is_zoomed = (): boolean => topic_list_props.on_show_all === undefined;
    return (
        <ul
            class="topic-list"
            style={{
                "--color-sidebar-channel": vivid_channel_color(topic_list_props.channel.color),
            }}
        >
            <LazyRows
                each={topic_list_props.list.items}
                row_key={(item) => item.topic}
                always_draw={(item) => item.is_active}
                as="li"
            >
                {(item, index) => (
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
                        aria-setsize={is_zoomed() ? topic_list_props.list.items.length : undefined}
                        aria-posinset={is_zoomed() ? index() + 1 : undefined}
                    >
                        <a
                            class="left-sidebar-row topic-row text-selectable-link"
                            draggable="false"
                            href={narrow_permalink_hash(
                                {
                                    kind: "topic",
                                    channel_id: topic_list_props.channel.stream_id,
                                    topic: item().topic,
                                },
                                item().latest_message_id,
                                url_context,
                            )}
                            aria-current={item().is_active ? "page" : undefined}
                            onContextMenu={(event) => {
                                open_sidebar_popover_at_pointer(
                                    popover_target(item().topic),
                                    event,
                                );
                            }}
                        >
                            <TopicName topic={item().topic} />
                            <TopicMarker item={item()} />
                            <UnreadCount
                                count={item().unread_count}
                                quiet={is_faded(item(), topic_list_props.channel)}
                            />
                        </a>
                        <SidebarPopoverButton target={popover_target(item().topic)} />
                    </li>
                )}
            </LazyRows>
            <Show when={topic_list_props.list.has_more && topic_list_props.on_show_all}>
                {(on_show_all) => (
                    <li class="left-sidebar-item topic-item">
                        <button
                            type="button"
                            class={[
                                "left-sidebar-row topic-row left-sidebar-more-row",
                                {
                                    "left-sidebar-more-row-unread":
                                        topic_list_props.list.more_unread_count > 0 &&
                                        !topic_list_props.list.more_unread_count_muted,
                                },
                            ]}
                            onClick={() => {
                                on_show_all()();
                            }}
                        >
                            <span class="row-name">
                                {$t({defaultMessage: "All topics"})}
                                <ChevronRightIcon class="left-sidebar-more-arrow" />
                            </span>
                            <Show when={topic_list_props.list.more_has_unread_mention}>
                                <UnreadMentionMarker />
                            </Show>
                            <UnreadCount
                                count={topic_list_props.list.more_unread_count}
                                quiet={topic_list_props.list.more_unread_count_muted}
                            />
                        </button>
                    </li>
                )}
            </Show>
        </ul>
    );
}
