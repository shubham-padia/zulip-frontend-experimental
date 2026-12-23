// A channel's icon on a square in the channel's color.

import "./channel_tile.css";

import type {JSX} from "@solidjs/web";

import {vivid_channel_color} from "../channel_color.ts";
import {ChannelIcon} from "../icons.tsx";
import {use_app} from "../state/app_context.ts";
import {subscription_color} from "../state/channel_info.ts";
import type {ChannelInfo} from "../state/types.ts";

export function ChannelTile(props: {
    channel: Pick<ChannelInfo, "stream_id" | "invite_only" | "is_web_public"> & {
        is_archived?: boolean | undefined;
    };
    class?: string;
}): JSX.Element {
    const {state} = use_app();
    return (
        <span
            class={["channel-tile", props.class]}
            style={{
                "--color-channel": vivid_channel_color(
                    subscription_color(state, props.channel.stream_id),
                ),
            }}
        >
            <ChannelIcon class="channel-tile-icon" channel={props.channel} />
        </span>
    );
}
