// An item of the message actions menu, which a phone shows in a card of
// its sheet.

import type {JSX} from "@solidjs/web";

import {PopoverMenuItem} from "../popovers/popover.tsx";

import type {MenuItem} from "./message_menu_items.tsx";

export function MessageMenuItem(props: {
    item: MenuItem;
    hotkey?: string | undefined;
    danger: boolean;
}): JSX.Element {
    return (
        <PopoverMenuItem
            class={`message-menu-${props.item.key}`}
            icon={props.item.icon}
            label={props.item.label}
            hotkey={props.hotkey}
            danger={props.danger}
            keep_open={props.item.keep_open === true}
            on_click={() => {
                props.item.run();
            }}
        />
    );
}
