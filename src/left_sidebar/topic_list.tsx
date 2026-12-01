// The topics of the current channel in the left sidebar, as Zulip's
// web/src/topic_list.ts (Apache-2.0).

import type {JSX} from "@solidjs/web";
import {For, Show} from "solid-js";

import {vivid_channel_color} from "../channel_color.ts";
import {$t} from "../i18n.ts";
import {narrow_to_hash} from "../narrow_url.ts";
import {
    SidebarPopoverButton,
    open_sidebar_popover_at_pointer,
} from "../popovers/sidebar_popover_buttons.tsx";
import {use_app} from "../state/app_context.ts";
import {make_narrow_url_context} from "../state/narrow_url_context.ts";
import type {Channel} from "../state/types.ts";

import {TopicName, UnreadCount} from "./sidebar_row_parts.tsx";
import type {TopicList as TopicListData} from "./topic_list_data.ts";

export function TopicList(topic_list_props: {
    channel: Channel;
    list: TopicListData;
    show_all: boolean;
    on_toggle_show_all: () => void;
}): JSX.Element {
    const {state} = use_app();
    const url_context = make_narrow_url_context(state);
    const topic_target = (topic: string): {kind: "topic"; channel_id: number; topic: string} => ({
        kind: "topic",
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
                                open_sidebar_popover_at_pointer(topic_target(item().topic), event);
                            }}
                        >
                            <TopicName topic={item().topic} />
                            <UnreadCount count={item().unread_count} />
                        </a>
                        <SidebarPopoverButton target={topic_target(item().topic)} />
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
                            <UnreadCount count={topic_list_props.list.more_unread_count} />
                        </Show>
                    </button>
                </li>
            </Show>
        </ul>
    );
}
