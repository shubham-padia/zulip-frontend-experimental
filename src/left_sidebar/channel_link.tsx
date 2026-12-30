// A channel in a list of the left sidebar's: its sign, its name and
// its unread count, which lead to it, and a right click for its menu.

import type {JSX} from "@solidjs/web";
import type {Accessor} from "solid-js";
import {Show, createMemo} from "solid-js";

import {channel_url_by_user_setting} from "../channels/channel_url.ts";
import {$t} from "../i18n.ts";
import {ChannelIcon} from "../icons.tsx";
import {narrow_place} from "../narrow_place.ts";
import type {Narrow} from "../narrow_url.ts";
import {open_sidebar_popover_at_pointer} from "../popovers/sidebar_popover_buttons.tsx";
import {use_app} from "../state/app_context.ts";
import type {Channel} from "../state/types.ts";
import type {CountDisplay} from "../state/unread_counts.ts";
import {
    channel_count_display,
    is_same_count_display,
    shared_unread_counts,
} from "../state/unread_counts.ts";

import "./left_sidebar.css";
import type {PhoneChannelList} from "./phone_channel_list.ts";
import {PhoneChannelText} from "./phone_channel_text.tsx";
import {CountMarks} from "./sidebar_row_parts.tsx";

// Each row recomputes on any unread change, but updates its count and
// classes only when its own display changes.
export function create_channel_count(channel: () => Channel): Accessor<CountDisplay> {
    const {state} = use_app();
    const {counts, mentions} = shared_unread_counts(state);
    return createMemo(
        (): CountDisplay =>
            channel_count_display(
                counts(),
                mentions(),
                channel().stream_id,
                state.user_settings.web_stream_unreads_count_display_policy,
            ),
        {equals: is_same_count_display},
    );
}

export function ChannelLink(props: {
    channel: Channel;
    // The view's narrow, undefined in views such as Inbox.
    narrow: Narrow | undefined;
    is_current: boolean;
    count: CountDisplay;
    // On a phone, where the row says more.
    phone_list?: PhoneChannelList | undefined;
    on_open: (channel_id: number) => void;
}): JSX.Element {
    const {state} = use_app();
    const channel = (): Channel => props.channel;
    // From a topic, a click on its channel leads to all of it.
    const click_hint = (): {text: string; key: string} | undefined => {
        const place = narrow_place(props.narrow);
        if (place.topic === undefined || place.channel_id !== channel().stream_id) {
            return undefined;
        }
        return state.user_settings.web_channel_default_view === "list_of_topics"
            ? {text: $t({defaultMessage: "Go to list of topics"}), key: "Y"}
            : {text: $t({defaultMessage: "Go to channel feed"}), key: "S"};
    };
    return (
        <a
            class="left-sidebar-row channel-row text-selectable-link"
            draggable="false"
            data-channel-id={channel().stream_id}
            href={channel_url_by_user_setting(state, channel().stream_id)}
            aria-current={props.is_current ? "page" : undefined}
            onClick={(event) => {
                // A modified click opens the link, to the channel's
                // feed or list of topics, in a new tab or window.
                if (event.metaKey || event.ctrlKey || event.shiftKey) {
                    return;
                }
                event.preventDefault();
                props.on_open(channel().stream_id);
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
                when={props.phone_list}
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
                        <CountMarks display={props.count} />
                    </>
                }
            >
                {(phone_list) => (
                    <PhoneChannelText
                        channel={channel()}
                        display={props.count}
                        list={phone_list()}
                    />
                )}
            </Show>
        </a>
    );
}
