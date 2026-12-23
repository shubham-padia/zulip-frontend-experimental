// On a phone, a long press on a tab or on a row of the Channels tab
// opens its menu, whose button is only there for screen readers, or
// beside a channel's topics.

import {onSettled} from "solid-js";

import {watch_long_press} from "../long_press.ts";

const ROW_SELECTOR = ".channel-row, .topic-row, .phone-view, .phone-tab";
const MENU_BUTTON_SELECTOR = ".sidebar-popover-trigger";

function menu_button(row: HTMLElement): HTMLElement | null | undefined {
    return row.parentElement?.querySelector<HTMLElement>(`:scope > ${MENU_BUTTON_SELECTOR}`);
}

// Android opens a context menu for a long press, before
// watch_long_press does; iOS has none.
function on_context_menu(event: MouseEvent): void {
    if (
        event instanceof PointerEvent &&
        event.pointerType === "touch" &&
        event.target instanceof Element &&
        event.target.closest(ROW_SELECTOR) !== null
    ) {
        event.preventDefault();
        event.stopPropagation();
    }
}

// Takes the element that holds the rows or tabs, once it is there.
export function use_long_press_menus(root: () => HTMLElement | undefined): void {
    onSettled(() => {
        const element = root();
        if (element === undefined) {
            return undefined;
        }
        element.addEventListener("contextmenu", on_context_menu, {capture: true});
        const stop = watch_long_press(
            element,
            ROW_SELECTOR,
            (row) => {
                menu_button(row)?.click();
            },
            "button",
        );
        return () => {
            element.removeEventListener("contextmenu", on_context_menu, {capture: true});
            stop();
        };
    });
}
