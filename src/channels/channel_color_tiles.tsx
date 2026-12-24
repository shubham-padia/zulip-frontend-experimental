// Zulip's colors for a channel to choose from, each on the channel's
// own tile, as lists will show it.

import "./channel_color_tiles.css";

import type {JSX} from "@solidjs/web";
import {For} from "solid-js";

import {channel_color_palette, vivid_channel_color} from "../channel_color.ts";
import {$t} from "../i18n.ts";
import {ChannelIcon} from "../icons.tsx";
import type {ChannelInfo} from "../state/types.ts";

export function ChannelColorTiles(props: {
    channel: ChannelInfo;
    color: string | undefined;
    // A menu's choices take the arrow keys.
    in_menu?: boolean;
    on_change: (color: string) => void;
}): JSX.Element {
    return (
        <div
            class="channel-color-tiles"
            role={props.in_menu === true ? "group" : "radiogroup"}
            aria-label={$t({defaultMessage: "Channel color"})}
        >
            <For each={channel_color_palette.flat()}>
                {(color) => (
                    <button
                        type="button"
                        class={[
                            "channel-tile channel-color-tile",
                            {"popover-menu-item": props.in_menu === true},
                        ]}
                        role={props.in_menu === true ? "menuitemradio" : "radio"}
                        aria-checked={props.color?.toLowerCase() === color ? "true" : "false"}
                        aria-label={color}
                        data-tooltip={color}
                        style={{"--color-channel": vivid_channel_color(color)}}
                        onClick={() => {
                            props.on_change(color);
                        }}
                    >
                        <ChannelIcon class="channel-color-tile-icon" channel={props.channel} />
                    </button>
                )}
            </For>
        </div>
    );
}
