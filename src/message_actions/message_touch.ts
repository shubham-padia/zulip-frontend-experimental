// A feed's messages under a finger, which cannot hover: as in
// Zulip's click_handlers.ts, a long press on a message selects it and
// opens its message actions menu, and a tap on a message shows its
// controls until the next tap on it.

import {onSettled} from "solid-js";

import {watch_long_press} from "./long_press.ts";
import type {MessageActions} from "./message_actions.ts";

const MESSAGE_ROW_SELECTOR = ".message-row[data-message-id]";

// What a tap on a message does not toggle the controls for, as the
// feed's own clicks.
const CONTROL_SELECTOR = "a, button, input, textarea, summary, [role='button']";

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
        const stop_watching = watch_long_press(element, MESSAGE_ROW_SELECTOR, (row) => {
            const message_id = message_id_of(row);
            message_actions.select(message_id);
            if (message_actions.menu()?.message_id !== message_id) {
                message_actions.toggle_menu(message_id);
            }
        });

        let touch = false;
        const on_pointerdown = (event: PointerEvent): void => {
            touch = event.pointerType === "touch";
        };
        const on_click = (event: MouseEvent): void => {
            if (
                !touch ||
                event.defaultPrevented ||
                !(event.target instanceof Element) ||
                event.target.closest(CONTROL_SELECTOR) !== null ||
                document.getSelection()?.type === "Range"
            ) {
                return;
            }
            const row = event.target.closest<HTMLElement>(MESSAGE_ROW_SELECTOR);
            if (row !== null && element.contains(row)) {
                message_actions.toggle_touch_controls(message_id_of(row));
            }
        };
        element.addEventListener("pointerdown", on_pointerdown);
        element.addEventListener("click", on_click);
        return () => {
            stop_watching();
            element.removeEventListener("pointerdown", on_pointerdown);
            element.removeEventListener("click", on_click);
        };
    });
}
