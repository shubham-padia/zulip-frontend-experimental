// The page of a channel's menu that changes its color.

import type {JSX} from "@solidjs/web";

import {ChannelColorTiles} from "../channels/channel_color_tiles.tsx";
import {report_failure} from "../hotkeys/report_failure.ts";
import {$t} from "../i18n.ts";
import {PaletteIcon} from "../icons.tsx";
import {use_app} from "../state/app_context.ts";
import type {ChannelInfo} from "../state/types.ts";

import {PopoverMenuItem, PopoverMenuSeparator} from "./popover.tsx";

export function ChannelColorChoices(props: {
    channel: ChannelInfo;
    color: string | undefined;
}): JSX.Element {
    const {state, actions} = use_app();
    let custom_color_input: HTMLInputElement | undefined;

    function set_color(color: string): void {
        void report_failure(
            state,
            actions.set_subscription_property(props.channel.stream_id, {
                property: "color",
                value: color,
            }),
        );
    }

    return (
        <>
            <div class="channel-menu-color-tiles">
                <ChannelColorTiles
                    in_menu
                    channel={props.channel}
                    color={props.color}
                    on_change={set_color}
                />
            </div>
            <PopoverMenuSeparator />
            <div class="channel-custom-color">
                <PopoverMenuItem
                    icon={PaletteIcon}
                    label={$t({defaultMessage: "Custom color"})}
                    keep_open
                    on_click={() => {
                        custom_color_input?.click();
                    }}
                />
                <input
                    ref={(element) => {
                        custom_color_input = element;
                    }}
                    type="color"
                    class="channel-custom-color-input"
                    tabindex={-1}
                    // The item before it opens it.
                    aria-hidden="true"
                    value={props.color ?? ""}
                    onChange={(event) => {
                        set_color(event.currentTarget.value);
                    }}
                />
            </div>
        </>
    );
}
