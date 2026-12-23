// The button that opens a user's card from the user list, as the
// vertical ellipsis of Zulip's buddy list rows.

import "../controls/icon_button.css";
import "./sidebar_popover_trigger.css";
import "./sidebar_row_button.css";

import type {JSX} from "@solidjs/web";

import {$t} from "../i18n.ts";
import {MoreVerticalIcon} from "../icons.tsx";

import {is_popover_open_from, toggle_popover} from "./popover_state.ts";

export function UserCardButton(props: {user_id: number}): JSX.Element {
    let button: HTMLButtonElement | undefined;
    return (
        <button
            ref={(element) => {
                button = element;
            }}
            type="button"
            class="icon-button icon-button-small sidebar-row-button sidebar-popover-trigger"
            aria-label={$t({defaultMessage: "View user card"})}
            aria-haspopup="dialog"
            aria-expanded={is_popover_open_from(button) ? "true" : "false"}
            onClick={(event) => {
                toggle_popover({
                    kind: "user_card",
                    user_id: props.user_id,
                    anchor: event.currentTarget,
                    placement: "left-start",
                });
            }}
        >
            <MoreVerticalIcon class="icon-button-icon" />
        </button>
    );
}
