// The vertical ellipsis at the end of an Inbox channel header, which
// opens the channel's menu, as the .inbox-stream-menu button of
// zulip/zulip's inbox_stream_header_row.hbs (Apache-2.0).

import "./inbox_channel_menu_button.css";

import type {JSX} from "@solidjs/web";

import {$t} from "../i18n.ts";
import {MoreVerticalIcon} from "../icons.tsx";

import {is_popover_open_from, toggle_popover} from "./popover_state.ts";

export function InboxChannelMenuButton(props: {channel_id: number}): JSX.Element {
    let button: HTMLButtonElement | undefined;
    return (
        <button
            ref={(element) => {
                button = element;
            }}
            type="button"
            class="inbox-channel-menu-button"
            data-nav-col=""
            aria-label={$t({defaultMessage: "Channel actions"})}
            data-tooltip={$t({defaultMessage: "Channel actions"})}
            aria-haspopup="menu"
            aria-expanded={is_popover_open_from(button) ? "true" : "false"}
            onClick={(event) => {
                // As in the web app, the menu opens beside the button,
                // as the left sidebar's does.
                toggle_popover({
                    kind: "channel",
                    channel_id: props.channel_id,
                    context: "inbox",
                    anchor: event.currentTarget,
                    placement: "right-start",
                });
            }}
        >
            <MoreVerticalIcon class="app-icon" />
        </button>
    );
}
