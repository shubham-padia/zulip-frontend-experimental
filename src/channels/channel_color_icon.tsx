// A channel's icon in the channel's color.

import type {JSX} from "@solidjs/web";

import {vivid_channel_color} from "../channel_color.ts";
import {ChannelIcon} from "../icons.tsx";
import {use_app} from "../state/app_context.ts";
import {subscription_color} from "../state/channel_info.ts";
import type {ChannelInfo} from "../state/types.ts";

export function ChannelColorIcon(props: {
    channel: ChannelInfo;
    class?: string;
    icon_class: string;
}): JSX.Element {
    const {state} = use_app();
    return (
        <span
            class={props.class}
            style={{
                color: vivid_channel_color(subscription_color(state, props.channel.stream_id)),
            }}
        >
            <ChannelIcon class={props.icon_class} channel={props.channel} />
        </span>
    );
}
