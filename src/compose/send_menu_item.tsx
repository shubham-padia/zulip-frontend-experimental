// An item of the send menu. The menu is not a popover, so Enter and
// Space on an item must not reach the compose box around it.

import type {JSX} from "@solidjs/web";

export function SendMenuItem(props: {
    // Whether it is chosen, for an item that is one of several choices.
    checked?: boolean;
    class?: string;
    // Names the item that schedules at a certain time.
    send_later_option?: string;
    on_choose: () => void;
    children: JSX.Element;
}): JSX.Element {
    return (
        <div
            class={["popover-menu-item", props.class]}
            role={props.checked === undefined ? "menuitem" : "menuitemradio"}
            tabindex={-1}
            aria-checked={
                props.checked === undefined ? undefined : props.checked ? "true" : "false"
            }
            data-send-later-option={props.send_later_option}
            onClick={() => {
                props.on_choose();
            }}
            onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    event.stopPropagation();
                    props.on_choose();
                }
            }}
        >
            {props.children}
        </div>
    );
}
