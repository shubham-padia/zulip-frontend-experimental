// The button that opens a user's card from the user list, as the
// vertical ellipsis of Zulip's buddy list rows.

import "../controls/icon_button.css";
import "./sidebar_popover_trigger.css";
import "./sidebar_row_button.css";

import type {JSX} from "@solidjs/web";

import {$t} from "../i18n.ts";
import {MoreVerticalIcon} from "../icons.tsx";

import {PopoverButton} from "./popover_button.tsx";

export function UserCardButton(props: {user_id: number}): JSX.Element {
    return (
        <PopoverButton
            popover={{kind: "user_card", user_id: props.user_id, placement: "left-start"}}
            popup="dialog"
            class="icon-button icon-button-small sidebar-row-button sidebar-popover-trigger"
            label={$t({defaultMessage: "View user card"})}
        >
            <MoreVerticalIcon class="icon-button-icon" />
        </PopoverButton>
    );
}
