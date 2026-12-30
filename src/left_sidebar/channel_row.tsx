// A channel in the left sidebar, with its topics below it while it is
// the current one, as zulip/zulip's stream_sidebar_row.hbs
// (Apache-2.0).

import type {JSX} from "@solidjs/web";
import {Show, createMemo} from "solid-js";

import {vivid_channel_color} from "../channel_color.ts";
import {channel_url_by_user_setting} from "../channels/channel_url.ts";
import {$t} from "../i18n.ts";
import {ChannelIcon, SearchIcon} from "../icons.tsx";
import {narrow_place} from "../narrow_place.ts";
import {narrow_to_hash} from "../narrow_url.ts";
import {
    SidebarPopoverButton,
    open_sidebar_popover_at_pointer,
} from "../popovers/sidebar_popover_buttons.tsx";
import {use_app} from "../state/app_context.ts";
import {can_post_messages_in_channel} from "../state/message_permissions.ts";
import {make_narrow_url_context} from "../state/narrow_url_context.ts";
import type {AppState, Channel} from "../state/types.ts";
import type {CountDisplay} from "../state/unread_counts.ts";
import {
    channel_count_display,
    is_same_count_display,
    shared_unread_counts,
} from "../state/unread_counts.ts";
import {LazyRows} from "../views/lazy_rows.tsx";

import "../controls/icon_button.css";
import "../popovers/sidebar_row_button.css";
import "./left_sidebar.css";
import {use_channel_list} from "./channel_list_context.ts";
import {NewTopicButton} from "./new_topic_button.tsx";
import {PhoneChannelText} from "./phone_channel_text.tsx";
import {CountMarks} from "./sidebar_row_parts.tsx";
import {TopicList} from "./topic_list.tsx";

export function can_post_in(channel: Channel, state: AppState): boolean {
    return !state.is_spectator && can_post_messages_in_channel(state, channel);
}

// A zoomed-in channel's row shows all its topics, and no button to
// search them.
export function ChannelRow(props: {channel: Channel; zoomed?: boolean}): JSX.Element {
    const {state} = use_app();
    const list = use_channel_list();
    const {counts, mentions} = shared_unread_counts(state);
    const url_context = make_narrow_url_context(state);
    const channel = (): Channel => props.channel;
    // From a topic, a click on its channel leads to all of it.
    const click_hint = (): {text: string; key: string} | undefined => {
        const place = narrow_place(list.narrow());
        if (place.topic === undefined || place.channel_id !== channel().stream_id) {
            return undefined;
        }
        return state.user_settings.web_channel_default_view === "list_of_topics"
            ? {text: $t({defaultMessage: "Go to list of topics"}), key: "Y"}
            : {text: $t({defaultMessage: "Go to channel feed"}), key: "S"};
    };
    // Each row recomputes on any unread change, but updates its
    // count and classes only when its own display changes.
    const display = createMemo(
        (): CountDisplay =>
            channel_count_display(
                counts(),
                mentions(),
                channel().stream_id,
                state.user_settings.web_stream_unreads_count_display_policy,
            ),
        {equals: is_same_count_display},
    );
    // On paper, as the page beside it, which a phone's list is already.
    const is_open = (): boolean =>
        channel().stream_id === list.current_channel_id() &&
        props.zoomed !== true &&
        list.phone_list === undefined;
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
            <a
                class="left-sidebar-row channel-row text-selectable-link"
                draggable="false"
                data-channel-id={channel().stream_id}
                href={channel_url_by_user_setting(state, channel().stream_id)}
                aria-current={list.is_channel_view(channel().stream_id) ? "page" : undefined}
                onClick={(event) => {
                    // A modified click opens the link, to the channel's
                    // feed or list of topics, in a new tab or window.
                    if (event.metaKey || event.ctrlKey || event.shiftKey) {
                        return;
                    }
                    event.preventDefault();
                    void list.open_channel(channel().stream_id);
                }}
                onContextMenu={(event) => {
                    open_sidebar_popover_at_pointer(
                        {kind: "channel", channel_id: channel().stream_id},
                        event,
                    );
                }}
            >
                <ChannelIcon class="channel-icon channel-sign" channel={channel()} />
                <Show
                    when={list.phone_list}
                    fallback={
                        <>
                            <span
                                dir="auto"
                                class="row-name"
                                data-tooltip={click_hint()?.text ?? channel().name}
                                data-tooltip-hotkey={click_hint()?.key}
                                data-tooltip-slow=""
                                data-tooltip-truncated={click_hint() === undefined ? "" : undefined}
                            >
                                {channel().name}
                            </span>
                            <CountMarks display={display()} />
                        </>
                    }
                >
                    {(phone_list) => (
                        <PhoneChannelText
                            channel={channel()}
                            display={display()}
                            list={phone_list()}
                        />
                    )}
                </Show>
            </a>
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
