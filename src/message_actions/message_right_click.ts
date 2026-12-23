// With the web_right_click_opens_message_actions_menu setting, a
// right-click on a message's content opens its message actions menu
// where the mouse is, instead of the browser's menu, as zulip/zulip's
// click_handlers.ts initialize_right_click_message_actions_menu
// (Apache-2.0).

import {onSettled} from "solid-js";

import {has_mac_keyboard} from "../compose/compose_textarea.ts";
import {selected_message_ids} from "../message_feed/copy_messages.ts";
import type {AppState} from "../state/types.ts";

import type {MessageActions} from "./message_actions.ts";
import {CONTROL_SELECTOR, MESSAGE_ROW_SELECTOR, message_id_of_row} from "./message_click.ts";

const CONTENT_SELECTOR = ".message-content, .message-status-text";

// Where the browser's own menu is more useful, such as to open a link
// in a new tab or to copy an image.
const OWN_MENU_SELECTOR = `${CONTROL_SELECTOR}, img:not(.emoji), .user-mention, .user-group-mention`;

// Whether the point is on selected text in the element. This tests the
// selected part of each text node, because a range's rectangles also
// cover the blank area around a fully selected paragraph.
function is_point_on_selected_text(
    selection: Selection,
    element: Node,
    point: {x: number; y: number},
): boolean {
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
        for (let index = 0; index < selection.rangeCount; index += 1) {
            const range = selection.getRangeAt(index);
            if (!range.intersectsNode(node)) {
                continue;
            }
            const selected = document.createRange();
            selected.selectNodeContents(node);
            if (node === range.startContainer) {
                selected.setStart(node, range.startOffset);
            }
            if (node === range.endContainer) {
                selected.setEnd(node, range.endOffset);
            }
            for (const rect of selected.getClientRects()) {
                if (
                    point.x >= rect.left &&
                    point.x <= rect.right &&
                    point.y >= rect.top &&
                    point.y <= rect.bottom
                ) {
                    return true;
                }
            }
        }
    }
    return false;
}

export function use_message_right_click(
    root: () => HTMLElement | undefined,
    state: AppState,
    message_actions: MessageActions,
): void {
    onSettled(() => {
        const feed = root();
        /* v8 ignore if -- @preserve The feed is there once it has settled. */
        if (feed === undefined) {
            return undefined;
        }
        // The right-click in progress: the message whose menu it opens,
        // whether it is a Mac's Control-click, and the selection for the
        // menu to quote. Decided on mousedown, before the browser changes
        // the selection for its own menu.
        let right_click:
            {message_id: number; is_control_click: boolean; ranges: Range[]} | undefined;
        // Safari sends a click after a Control-click, which must not act
        // as a click on the message.
        let ignore_next_click = false;

        const forget = (): void => {
            right_click = undefined;
            ignore_next_click = false;
        };
        // A menu opened from the keyboard is the browser's.
        const on_keydown = (event: KeyboardEvent): void => {
            // A key held down during the right-click repeats.
            if (!event.repeat) {
                forget();
            }
        };
        const on_click = (event: MouseEvent): void => {
            if (ignore_next_click) {
                ignore_next_click = false;
                event.stopPropagation();
            }
        };
        const on_mousedown = (event: MouseEvent): void => {
            const is_control_click = event.button === 0 && event.ctrlKey && has_mac_keyboard();
            if (
                !state.user_settings.web_right_click_opens_message_actions_menu ||
                (event.button !== 2 && !is_control_click) ||
                !(event.target instanceof Element) ||
                event.target.closest(OWN_MENU_SELECTOR) !== null
            ) {
                return;
            }
            const content = event.target.closest(CONTENT_SELECTOR);
            const row = content?.closest<HTMLElement>(MESSAGE_ROW_SELECTOR);
            if (content === null || row === null || row === undefined) {
                return;
            }
            const message_id = message_id_of_row(row);
            let ranges: Range[] = [];
            const selection = window.getSelection();
            if (selection !== null && selection.toString() !== "") {
                // Some browsers clear the selection on a right-click.
                event.preventDefault();
                // On the selected text, or on another message, the
                // browser's menu can copy or search for the selection.
                if (
                    !selected_message_ids(selection, feed).includes(message_id) ||
                    is_point_on_selected_text(selection, content, {
                        x: event.clientX,
                        y: event.clientY,
                    })
                ) {
                    return;
                }
                ranges = Array.from({length: selection.rangeCount}, (_, index) =>
                    selection.getRangeAt(index).cloneRange(),
                );
            }
            if (state.messages[message_id]?.is_local_echo === false) {
                right_click = {message_id, is_control_click, ranges};
            }
        };
        const on_contextmenu = (event: MouseEvent): void => {
            if (right_click === undefined) {
                return;
            }
            const {message_id, is_control_click, ranges} = right_click;
            right_click = undefined;
            ignore_next_click = is_control_click;
            event.preventDefault();
            // Safari selects the word under the mouse; the menu quotes
            // what the user selected.
            const selection = window.getSelection();
            selection?.removeAllRanges();
            for (const range of ranges) {
                selection?.addRange(range);
            }
            message_actions.open_menu_at(message_id, {x: event.clientX, y: event.clientY});
        };

        document.addEventListener("mousedown", forget, {capture: true});
        document.addEventListener("keydown", on_keydown, {capture: true});
        document.addEventListener("click", on_click, {capture: true});
        feed.addEventListener("mousedown", on_mousedown);
        feed.addEventListener("contextmenu", on_contextmenu);
        return () => {
            document.removeEventListener("mousedown", forget, {capture: true});
            document.removeEventListener("keydown", on_keydown, {capture: true});
            document.removeEventListener("click", on_click, {capture: true});
            feed.removeEventListener("mousedown", on_mousedown);
            feed.removeEventListener("contextmenu", on_contextmenu);
        };
    });
}
