// The name of a user, group or channel that opens its card, as
// zulip/zulip's view_user_profile, view_user_group and
// view-stream-card elements do.

import "./card_button.css";

import type {JSX} from "@solidjs/web";

import type {CardTarget} from "./popover_state.ts";
import {is_popover_open_from, toggle_card} from "./popover_state.ts";

export function CardButton(props: {
    card: CardTarget;
    class?: JSX.ClassValue;
    children: JSX.Element;
}): JSX.Element {
    let button: HTMLButtonElement | undefined;
    return (
        <button
            ref={(element) => {
                button = element;
            }}
            type="button"
            class={["card-button", props.class]}
            aria-haspopup="dialog"
            aria-expanded={is_popover_open_from(button) ? "true" : "false"}
            onClick={(event) => {
                toggle_card(props.card, event.currentTarget);
            }}
        >
            {props.children}
        </button>
    );
}
