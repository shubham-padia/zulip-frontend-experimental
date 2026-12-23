// The page of a channel's menu that changes its color.

import type {JSX} from "@solidjs/web";
import {For} from "solid-js";

import {channel_color_palette} from "../channel_color.ts";
import {report_failure} from "../hotkeys/report_failure.ts";
import {$t} from "../i18n.ts";
import {PaletteIcon} from "../icons.tsx";
import {use_app} from "../state/app_context.ts";

import {PopoverMenuItem, PopoverMenuSeparator} from "./popover.tsx";

export function ChannelColorChoices(props: {
    channel_id: number;
    color: string | undefined;
}): JSX.Element {
    const {state, actions} = use_app();
    let custom_color_input: HTMLInputElement | undefined;

    function set_color(color: string): void {
        void report_failure(
            state,
            actions.set_subscription_property(props.channel_id, {property: "color", value: color}),
        );
    }

    return (
        <>
            <div
                class="channel-color-swatches"
                role="group"
                aria-label={$t({defaultMessage: "Channel color"})}
            >
                <For each={channel_color_palette.flat()}>
                    {(color) => (
                        <button
                            type="button"
                            class="popover-menu-item channel-color-swatch"
                            role="menuitemradio"
                            aria-checked={props.color?.toLowerCase() === color ? "true" : "false"}
                            aria-label={color}
                            data-tooltip={color}
                            style={{"--color-swatch": color}}
                            onClick={() => {
                                set_color(color);
                            }}
                        />
                    )}
                </For>
            </div>
            <PopoverMenuSeparator />
            <div class="channel-custom-color">
                <PopoverMenuItem
                    icon={<PaletteIcon class="popover-menu-item-icon" />}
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
