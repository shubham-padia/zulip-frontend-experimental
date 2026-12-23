// The name of a user, group or channel that opens its card, as
// zulip/zulip's view_user_profile, view_user_group and
// view-stream-card elements do.

import "./card_button.css";

import type {JSX} from "@solidjs/web";

import {PopoverButton} from "./popover_button.tsx";
import type {CardTarget} from "./popover_state.ts";

export function CardButton(props: {
    card: CardTarget;
    class?: JSX.ClassValue;
    children: JSX.Element;
}): JSX.Element {
    return (
        <PopoverButton
            popover={{...props.card, placement: "right-start"}}
            popup="dialog"
            class={["card-button", props.class]}
        >
            {props.children}
        </PopoverButton>
    );
}
