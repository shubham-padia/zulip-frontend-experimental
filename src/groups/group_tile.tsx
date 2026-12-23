// A user group's icon on a square, as a channel's in the Channels
// overlay. All groups have the same color.

import "../channels/channel_tile.css";
import "./group_tile.css";

import type {JSX} from "@solidjs/web";

import {UserGroupIcon} from "../icons.tsx";

export function GroupTile(props: {class?: string}): JSX.Element {
    return (
        <span class={["channel-tile", "group-tile", props.class]}>
            <UserGroupIcon class="channel-tile-icon" />
        </span>
    );
}
