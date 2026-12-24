// Zulip's colors for a channel to choose from, each on the channel's
// own tile, as lists will show it.

import "./channel_color_tiles.css";

import type {JSX} from "@solidjs/web";
import {For} from "solid-js";

import {channel_color_palette, vivid_channel_color} from "../channel_color.ts";
import {$t} from "../i18n.ts";
import {ChannelIcon} from "../icons.tsx";
import {reading_order_key} from "../layout/page_direction.ts";
import {menu_focus_key} from "../popovers/menu_keys.ts";
import type {ChannelInfo} from "../state/types.ts";

// Moves the focus between the tiles as they lie on the screen, as
// Zulip's color_picker_popover.handle_keyboard.
function move_tile_focus(event: KeyboardEvent & {currentTarget: HTMLElement}): void {
    const tiles = [...event.currentTarget.querySelectorAll<HTMLElement>(".channel-color-tile")];
    const index = tiles.findIndex((tile) => tile === event.target);
    const columns = channel_color_palette[0]!.length;
    const key = reading_order_key(menu_focus_key(event));
    let next: number;
    switch (key) {
        case "ArrowDown":
            next = index + columns;
            break;
        case "ArrowUp":
            next = index - columns;
            break;
        case "ArrowLeft":
            next = index - 1;
            break;
        case "ArrowRight":
            next = index + 1;
            break;
        default:
            return;
    }
    if (index === -1 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) {
        return;
    }
    const tile = tiles[next];
    if (tile === undefined && (key === "ArrowDown" || key === "ArrowUp")) {
        // The menu around the tiles then moves on from their end.
        tiles.at(key === "ArrowDown" ? -1 : 0)!.focus();
        return;
    }
    event.preventDefault();
    event.stopPropagation();
    tile?.focus();
}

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
            onKeyDown={move_tile_focus}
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
