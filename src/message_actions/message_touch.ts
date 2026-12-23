// A feed's messages under a finger, which cannot hover: as in
// Zulip's click_handlers.ts, a long press on a message selects it and
// opens its message actions menu, and a tap on a message shows its
// controls until the next tap on it. On a phone, the menu is a sheet
// that has all of the controls, and a tap shows nothing.

import {onSettled} from "solid-js";

import {watch_long_press} from "../long_press.ts";
import {is_sheet_mode} from "../popovers/popover_sheet.ts";

import type {MessageActions} from "./message_actions.ts";
import {MESSAGE_ROW_SELECTOR, clicked_message_row, message_id_of_row} from "./message_click.ts";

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
            const message_id = message_id_of_row(row);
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
            const row = touch && !is_sheet_mode() ? clicked_message_row(event) : undefined;
            if (row !== undefined) {
                message_actions.toggle_touch_controls(message_id_of_row(row));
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
