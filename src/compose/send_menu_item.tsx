// An item of the send menu, which may be one of several choices.

import type {JSX} from "@solidjs/web";

export function SendMenuItem(props: {
    ref?: (element: HTMLButtonElement) => void;
    // Whether it is chosen, for an item that is one of several choices.
    checked?: boolean;
    class?: string;
    // Names the item that schedules at a certain time.
    send_later_option?: string;
    // Leaves the menu open when chosen.
    keep_open?: boolean;
    on_choose: () => void;
    children: JSX.Element;
}): JSX.Element {
    return (
        <button
            ref={props.ref}
            type="button"
            class={["popover-menu-item", props.class]}
            role={props.checked === undefined ? "menuitem" : "menuitemradio"}
            aria-checked={
                props.checked === undefined ? undefined : props.checked ? "true" : "false"
            }
            data-send-later-option={props.send_later_option}
            data-keep-open={props.keep_open === true ? "" : undefined}
            onClick={() => {
                props.on_choose();
            }}
        >
            {props.children}
        </button>
    );
}
