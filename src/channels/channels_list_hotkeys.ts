// The keys of the Channels overlay's list.

import type {Accessor} from "solid-js";

import {hotkey_priority, is_typing_target, use_hotkeys} from "../hotkeys/hotkey_dispatcher.ts";
import {reading_order_key} from "../layout/page_direction.ts";
import {open_narrow} from "../routing/open_view.ts";
import {use_app} from "../state/app_context.ts";
import {is_current_user_guest} from "../state/permissions.ts";
import type {ChannelInfo} from "../state/types.ts";

import {can_create_channels, can_toggle_subscription} from "./channel_permissions.ts";
import {remembered_tab} from "./channel_settings_pane.tsx";
import type {ChannelsTab} from "./channels_route.ts";
import {
    channels_settings_edit_url,
    channels_settings_section_url,
    new_channel_hash,
} from "./channels_route.ts";

const list_tabs: readonly ChannelsTab[] = ["subscribed", "available", "all"];

export function use_channel_list_hotkeys(options: {
    dialog: () => HTMLDialogElement | undefined;
    tab: Accessor<ChannelsTab>;
    channels: Accessor<ChannelInfo[]>;
    // The channel whose settings are open.
    selected: () => ChannelInfo | undefined;
    filter_input: () => HTMLInputElement | undefined;
    focus_row: (channel_id: number) => void;
    on_toggle: (channel: ChannelInfo) => void;
}): void {
    const {state} = use_app();
    // The overlay's keys, as the web app's hotkey.ts handles them in
    // the channel settings: Up and Down go through the rows, Left and
    // Right through the lists, Shift+S toggles the selected channel's
    // subscription, Shift+V views it and N starts a new channel. From
    // the filter, the first Up or Down goes back to the open channel's
    // row, and Up from the first row goes to the filter.
    use_hotkeys({
        keys: ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Shift+S", "Shift+V", "N"],
        priority: hotkey_priority.overlay,
        overlay: options.dialog,
        while_typing: true,
        run(key) {
            // Not from a dialog over the overlay, such as a
            // confirmation.
            const focused = document.activeElement;
            // The page has the focus once the focused row left the list.
            if (
                focused instanceof Element &&
                focused !== document.body &&
                focused.closest("dialog") !== options.dialog()
            ) {
                return false;
            }
            if (
                is_typing_target(focused) &&
                (focused !== options.filter_input() || !["ArrowUp", "ArrowDown"].includes(key))
            ) {
                return false;
            }
            const list = options.channels();
            const selected = options.selected();
            switch (key) {
                case "ArrowUp":
                case "ArrowDown": {
                    if (focused === options.filter_input() && selected !== undefined) {
                        options.focus_row(selected.stream_id);
                        return true;
                    }
                    const index = selected === undefined ? -1 : list.indexOf(selected);
                    const next =
                        selected === undefined
                            ? list[0]
                            : list[key === "ArrowUp" ? index - 1 : index + 1];
                    if (next !== undefined) {
                        window.location.hash = channels_settings_edit_url(next, remembered_tab());
                        options.focus_row(next.stream_id);
                    } else if (key === "ArrowUp") {
                        options.filter_input()?.focus();
                    }
                    return true;
                }
                case "ArrowLeft":
                case "ArrowRight": {
                    if (is_current_user_guest(state)) {
                        return false;
                    }
                    const index = list_tabs.indexOf(options.tab());
                    const next =
                        list_tabs[
                            reading_order_key(key) === "ArrowLeft"
                                ? Math.max(0, index - 1)
                                : Math.min(list_tabs.length - 1, index + 1)
                        ];
                    if (next !== undefined && next !== options.tab()) {
                        window.location.hash = channels_settings_section_url(next);
                    }
                    return true;
                }
                case "Shift+S":
                    if (selected === undefined || !can_toggle_subscription(state, selected)) {
                        return false;
                    }
                    options.on_toggle(selected);
                    return true;
                case "Shift+V":
                    if (selected === undefined) {
                        return false;
                    }
                    open_narrow(state, {kind: "channel", channel_id: selected.stream_id});
                    return true;
                default:
                    if (!can_create_channels(state)) {
                        return false;
                    }
                    window.location.hash = new_channel_hash;
                    return true;
            }
        },
    });
}
