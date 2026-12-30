// Clicks outside the open compose box, as the main click handler in
// Zulip's click_handlers.ts (Apache-2.0): a click on an empty part of
// the app closes the box, which saves a draft, and one on a link to
// another site or on a code block's copy button returns to writing.
//
// Unlike in Zulip, a click on a control never closes the box, so no
// control has to stop its click from getting here.

import {onSettled} from "solid-js";

import {CONTROL_SELECTOR} from "../message_actions/message_click.ts";

// An edge to resize something by gets a click at the end of a drag.
const USED_SELECTOR = `${CONTROL_SELECTOR}, select, .resize-handle`;
const LAYER_SELECTOR = "dialog, [role='dialog'], [popover], [role='listbox']";

function leads_back_to_writing(target: Element): boolean {
    return target.closest("a[target='_blank'], .copy-code-button") !== null;
}

export function use_compose_click_away(options: {
    compose_element: () => HTMLElement | undefined;
    is_open: () => boolean;
    focus_message: () => void;
    close: () => void;
}): void {
    onSettled(() => {
        const handle_click = (event: MouseEvent): void => {
            const {target} = event;
            if (
                !options.is_open() ||
                !(target instanceof Element) ||
                // What the click removed, such as a recipient's pill,
                // or what a browser extension added outside the page.
                !document.body.contains(target) ||
                options.compose_element()?.contains(target) === true ||
                target.closest(LAYER_SELECTOR) !== null ||
                // Selecting text, such as to copy it into the message.
                (document.getSelection()?.toString() ?? "") !== ""
            ) {
                return;
            }
            if (leads_back_to_writing(target)) {
                options.focus_message();
                return;
            }
            // A click that had a use, such as to reply to a message.
            if (event.defaultPrevented || target.closest(USED_SELECTOR) !== null) {
                return;
            }
            options.close();
        };
        document.addEventListener("click", handle_click);
        return () => {
            document.removeEventListener("click", handle_click);
        };
    });
}
