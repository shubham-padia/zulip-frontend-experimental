// Clicks on a feed's messages, as in Zulip's click_handlers.ts
// (Apache-2.0): a click on a message, but not on something in it that
// has its own use, replies to the message.

import {onSettled} from "solid-js";

export const MESSAGE_ROW_SELECTOR = ".message-row[data-message-id]";

// What in a message has its own use for a click. The message's
// content also has parts that prevent the click's default when they
// use it, such as mentions and images.
export const CONTROL_SELECTOR =
    "a, button, input, textarea, label, summary, audio, video, [role='button'], .user-card-trigger";

// As Zulip's mouse_drag.ts: how far the mouse may move between
// pressing and releasing for it to count as a click.
const MAX_CLICK_DISTANCE_PX = 20;

export function message_id_of_row(row: HTMLElement): number {
    return Number(row.dataset["messageId"]);
}

// The row of the message that a click is on, unless the click has
// another use, or selects text.
export function clicked_message_row(event: MouseEvent): HTMLElement | undefined {
    if (
        event.defaultPrevented ||
        !(event.target instanceof Element) ||
        event.target.closest(CONTROL_SELECTOR) !== null ||
        document.getSelection()?.type === "Range"
    ) {
        return undefined;
    }
    return event.target.closest<HTMLElement>(MESSAGE_ROW_SELECTOR) ?? undefined;
}

// Calls on_click for a click on a message. A tap, which shows the
// message's controls instead, does not count as with a mouse, as
// Zulip's select_message_function is not for phones. on_click returns
// whether the click replied to the message; others also count as
// clicks outside the compose box.
export function use_message_click(
    root: () => HTMLElement | undefined,
    on_click: (message_id: number, options: {with_mouse: boolean}) => boolean,
): void {
    onSettled(() => {
        const element = root();
        if (element === undefined) {
            return undefined;
        }
        let press: {x: number; y: number; touch: boolean} | undefined;
        const on_pointerdown = (event: PointerEvent): void => {
            press = {x: event.pageX, y: event.pageY, touch: event.pointerType === "touch"};
        };
        const handle_click = (event: MouseEvent): void => {
            const row = clicked_message_row(event);
            if (row === undefined) {
                return;
            }
            if (
                press !== undefined &&
                Math.abs(event.pageX - press.x) + Math.abs(event.pageY - press.y) >
                    MAX_CLICK_DISTANCE_PX
            ) {
                return;
            }
            if (on_click(message_id_of_row(row), {with_mouse: press?.touch !== true})) {
                event.preventDefault();
            }
        };
        element.addEventListener("pointerdown", on_pointerdown);
        element.addEventListener("click", handle_click);
        return () => {
            element.removeEventListener("pointerdown", on_pointerdown);
            element.removeEventListener("click", handle_click);
        };
    });
}
