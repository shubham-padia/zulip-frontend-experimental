// A channel in the left sidebar, with its topics below it while it is
// the current one, as zulip/zulip's stream_sidebar_row.hbs
// (Apache-2.0).

import type {JSX} from "@solidjs/web";
import {Show, createMemo} from "solid-js";

import {vivid_channel_color} from "../channel_color.ts";
import {$t} from "../i18n.ts";
import {SearchIcon} from "../icons.tsx";
import {narrow_to_hash} from "../narrow_url.ts";
import {SidebarPopoverButton} from "../popovers/sidebar_popover_buttons.tsx";
import {use_app} from "../state/app_context.ts";
import {can_post_messages_in_channel} from "../state/message_permissions.ts";
import {make_narrow_url_context} from "../state/narrow_url_context.ts";
import type {AppState, Channel} from "../state/types.ts";
import {LazyRows} from "../views/lazy_rows.tsx";

import "../controls/icon_button.css";
import "../popovers/sidebar_row_button.css";
import "./left_sidebar.css";
import {ChannelLink, create_channel_count} from "./channel_link.tsx";
import {use_channel_list} from "./channel_list_context.ts";
import {NewTopicButton} from "./new_topic_button.tsx";
import {TopicList} from "./topic_list.tsx";

export function can_post_in(channel: Channel, state: AppState): boolean {
    return !state.is_spectator && can_post_messages_in_channel(state, channel);
}

// A zoomed-in channel's row shows all its topics, and no button to
// search them.
export function ChannelRow(props: {channel: Channel; zoomed?: boolean}): JSX.Element {
    const {state} = use_app();
    const list = use_channel_list();
    const url_context = make_narrow_url_context(state);
    const channel = (): Channel => props.channel;
    const display = create_channel_count(channel);
    // On paper, as the page beside it, which a phone's list is already.
    const is_open = (): boolean =>
        channel().stream_id === list.current_channel_id() &&
        props.zoomed !== true &&
        !list.is_phone_screen();
    const shown_topics = createMemo(() => list.shown_topics(channel(), props.zoomed === true));
    return (
        <li
            class={[
                "left-sidebar-item",
                "channel-item",
                {
                    "is-active": list.is_channel_view(channel().stream_id),
                    "is-muted": channel().is_muted,
                    "has-unread": display().count > 0,
                    "channel-item-with-topics": shown_topics() !== undefined,
                    "channel-item-open page-colors": is_open(),
                },
            ]}
            style={{"--color-sidebar-channel": vivid_channel_color(channel().color)}}
        >
            <ChannelLink
                channel={channel()}
                narrow={list.narrow()}
                is_current={list.is_channel_view(channel().stream_id)}
                count={display()}
                marks_muted={list.is_phone_screen()}
                on_open={(channel_id) => {
                    void list.open_channel(channel_id);
                }}
            />
            <Show when={props.zoomed !== true}>
                <button
                    type="button"
                    class="icon-button icon-button-small sidebar-row-button channel-search-topics-button"
                    aria-label={$t({defaultMessage: "Search topics"})}
                    data-tooltip={$t({defaultMessage: "Search topics"})}
                    onClick={() => {
                        list.zoom_in(channel().stream_id);
                    }}
                >
                    <SearchIcon class="icon-button-icon" />
                </button>
            </Show>
            <Show when={can_post_in(channel(), state)}>
                <NewTopicButton
                    channel={channel()}
                    narrow={list.narrow()}
                    channel_hash={narrow_to_hash(
                        {kind: "channel", channel_id: channel().stream_id},
                        url_context,
                    )}
                />
            </Show>
            <SidebarPopoverButton target={{kind: "channel", channel_id: channel().stream_id}} />
            <Show when={shown_topics()}>
                {(topics) => (
                    <TopicList
                        channel={channel()}
                        list={topics()}
                        on_show_all={
                            props.zoomed === true
                                ? undefined
                                : () => {
                                      list.zoom_in(channel().stream_id);
                                  }
                        }
                    />
                )}
            </Show>
        </li>
    );
}

// The current channel's row is looked up in the document, to mark it
// and to scroll to it.
export function ChannelRows(props: {channels: readonly Channel[]}): JSX.Element {
    const list = use_channel_list();
    return (
        <LazyRows
            each={props.channels}
            row_key={(channel) => channel.stream_id}
            always_draw={(channel) => channel.stream_id === list.current_channel_id()}
            as="li"
        >
            {(channel) => <ChannelRow channel={channel()} />}
        </LazyRows>
    );
}
