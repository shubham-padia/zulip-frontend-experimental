// A channel's sign and name, in the settings lists that name channels
// in one of their cells.

import "../icons.css";
import "./channel_name.css";

import type {JSX} from "@solidjs/web";
import {createMemo} from "solid-js";

import {vivid_channel_color} from "../channel_color.ts";
import {$t} from "../i18n.ts";
import {ChannelIcon} from "../icons.tsx";
import {use_app} from "../state/app_context.ts";
import {find_channel, subscription_color} from "../state/channel_info.ts";

export function SettingsChannelName(props: {stream_id: number}): JSX.Element {
    const {state} = use_app();
    const channel = createMemo(() => find_channel(state, props.stream_id));
    return (
        <span
            class="settings-channel-name"
            style={{
                "--color-channel": vivid_channel_color(subscription_color(state, props.stream_id)),
            }}
        >
            <ChannelIcon class="channel-sign" channel={channel()} />
            <span dir="auto" class="settings-channel-name-text">
                {channel()?.name ?? $t({defaultMessage: "Unknown channel"})}
            </span>
        </span>
    );
}
