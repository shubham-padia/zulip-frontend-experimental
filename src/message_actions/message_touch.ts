// A feed's messages under a finger, which cannot hover: as in
// Zulip's click_handlers.ts, a long press on a message selects it and
// opens its message actions menu.

import {onSettled} from "solid-js";

import {watch_long_press} from "./long_press.ts";
import type {MessageActions} from "./message_actions.ts";

const MESSAGE_ROW_SELECTOR = ".message-row[data-message-id]";

function message_id_of(row: HTMLElement): number {
    return Number(row.dataset["messageId"]);
}

export function use_message_touch(
    root: () => HTMLElement | undefined,
    message_actions: MessageActions,
): void {
    onSettled(() => {
        const element = root();
        if (element === undefined) {
            return undefined;
        }
        return watch_long_press(element, MESSAGE_ROW_SELECTOR, (row) => {
            const message_id = message_id_of(row);
            message_actions.select(message_id);
            if (message_actions.menu()?.message_id !== message_id) {
                message_actions.toggle_menu(message_id);
            }
        });
    });
}
