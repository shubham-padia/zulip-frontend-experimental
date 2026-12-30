// An item of the message actions menu, which a phone shows in a card of
// its sheet.

import type {JSX} from "@solidjs/web";
import {Show} from "solid-js";

import type {PopoverAnchor} from "../popovers/popover.tsx";
import {PopoverMenuItem} from "../popovers/popover.tsx";
import type {Message} from "../state/types.ts";

import type {MessageActions} from "./message_actions.ts";
import type {MenuItem} from "./message_menu_items.tsx";
import {ReadersMenuItem} from "./readers_menu_item.tsx";

export function MessageMenuItem(props: {
    item: MenuItem;
    message: Message;
    message_actions: MessageActions;
    // What the menu opened by.
    anchor: PopoverAnchor;
    hotkey?: string | undefined;
    danger: boolean;
}): JSX.Element {
    return (
        <Show
            when={props.item.key !== "read_receipts"}
            fallback={
                <ReadersMenuItem
                    item={props.item}
                    message={props.message}
                    message_actions={props.message_actions}
                    anchor={props.anchor}
                    hotkey={props.hotkey}
                />
            }
        >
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
        </Show>
    );
}
