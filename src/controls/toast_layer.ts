// Keeps the toasts over whatever else is open. Menus and modal dialogs
// are in the browser's top layer, over everything that isn't, and the
// last one to open is on top. So the toasts are a popover, which shows
// again when something opens over them.
//
// Everything outside a modal dialog is inert, so the toasts go into it
// while it is open. Otherwise their buttons could not be pressed.

import {open_dialog} from "../focus_trap.ts";

function show_on_top(stack: HTMLElement): void {
    const holder = open_dialog(document) ?? document.body;
    if (stack.parentElement !== holder) {
        holder.append(stack);
    }
    // The unit tests' jsdom has no popovers.
    if (typeof stack.showPopover === "function") {
        stack.hidePopover();
        stack.showPopover();
    }
}

// Keeps the stack of toasts on top, until the returned function is
// called.
export function keep_on_top(stack: HTMLElement): () => void {
    show_on_top(stack);
    // The event doesn't bubble, but can be caught on its way down.
    const on_toggle = (event: Event): void => {
        const {target} = event;
        if (
            target instanceof HTMLElement &&
            target !== stack &&
            target.role !== "tooltip" &&
            "newState" in event &&
            event.newState === "open"
        ) {
            show_on_top(stack);
        }
    };
    document.addEventListener("toggle", on_toggle, {capture: true});
    // Not every browser has the event for dialogs, and one may go away
    // with the toasts in it.
    const dialogs = new MutationObserver((records) => {
        if (!stack.isConnected || records.some((record) => record.type === "attributes")) {
            show_on_top(stack);
        }
    });
    dialogs.observe(document.body, {attributeFilter: ["open"], childList: true, subtree: true});
    return () => {
        document.removeEventListener("toggle", on_toggle, {capture: true});
        dialogs.disconnect();
        if (stack.parentElement !== document.body) {
            document.body.append(stack);
        }
        if (typeof stack.hidePopover === "function") {
            stack.hidePopover();
        }
    };
}
