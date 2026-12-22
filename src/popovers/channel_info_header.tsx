// What a channel's popovers start with, as zulip/zulip's
// stream_info_header.hbs (Apache-2.0): its icon and name, and where
// asked, how many subscribers it has.

import "./channel_info_header.css";

import type {JSX} from "@solidjs/web";
import {Show} from "solid-js";

import {vivid_channel_color} from "../channel_color.ts";
import {$t} from "../i18n.ts";
import {ChannelIcon} from "../icons.tsx";
import {use_app} from "../state/app_context.ts";
import {subscription_color} from "../state/channel_info.ts";
import type {ChannelInfo} from "../state/types.ts";

export function ChannelInfoHeader(props: {
    channel: ChannelInfo;
    show_subscriber_count: boolean;
    ref?: (element: HTMLElement) => void;
    // What goes between the name and the count.
    children?: JSX.Element;
}): JSX.Element {
    const {state} = use_app();
    return (
        <>
            <div
                ref={(element) => {
                    props.ref?.(element);
                }}
                class="popover-menu-header channel-popover-header"
                style={{
                    "--color-popover-channel": vivid_channel_color(
                        subscription_color(state, props.channel.stream_id),
                    ),
                }}
            >
                <ChannelIcon class="channel-popover-icon" channel={props.channel} />
                <span dir="auto" class="channel-popover-name">
                    {props.channel.name}
                </span>
            </div>
            {props.children}
            <Show
                when={
                    props.show_subscriber_count &&
                    !state.is_spectator &&
                    props.channel.subscriber_count !== undefined
                }
            >
                <p class="channel-popover-subscriber-count">
                    {$t(
                        {
                            defaultMessage:
                                "{subscribers_count, plural, =0 {No subscribers} =1 {1 subscriber} other {# subscribers}}",
                        },
                        {subscribers_count: props.channel.subscriber_count},
                    )}
                </p>
            </Show>
        </>
    );
}
