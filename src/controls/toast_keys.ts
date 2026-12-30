// The way for the keyboard to a toast's buttons, such as Undo. The
// toasts are the last thing on the page, which many presses of Tab
// would not reach in the few seconds that they show. So the first Tab
// after a key brought up a toast goes to it, and leaving it goes back
// to where the user was. In a text field, Tab stays what it is.

import {is_typing_target} from "../hotkeys/hotkey_dispatcher.ts";
import {is_keyboard_used} from "../keyboard_used.ts";

// The button that shows the older toasts comes last, as what the user
// just did is why they press Tab.
function buttons(stack: HTMLElement): HTMLElement[] {
    return [".toast-action", ".toast-more"].flatMap((button) => [
        ...stack.querySelectorAll<HTMLElement>(`:scope .toast:not(.toast-waiting) ${button}`),
    ]);
}

let waits_for_tab = false;
let focus_before: HTMLElement | undefined;

// For each toast that opens.
export function offer_toast_to_keyboard(): void {
    waits_for_tab = is_keyboard_used();
}

function focus_back(): void {
    if (focus_before?.isConnected === true) {
        focus_before.focus({preventScroll: true});
    } else if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
    }
    focus_before = undefined;
}

// Listens while there are toasts, until the returned function is
// called.
export function watch_toast_keys(stack: HTMLElement): () => void {
    const on_keydown = (event: KeyboardEvent): void => {
        const {activeElement} = document;
        const targets = buttons(stack);
        const position = targets.findIndex((button) => button === activeElement);
        if (position === -1) {
            const [first] = targets;
            if (
                event.key !== "Tab" ||
                event.shiftKey ||
                !waits_for_tab ||
                first === undefined ||
                is_typing_target(activeElement)
            ) {
                return;
            }
            focus_before =
                activeElement instanceof HTMLElement && activeElement !== document.body
                    ? activeElement
                    : undefined;
            waits_for_tab = false;
            first.focus();
        } else if (event.key === "Escape") {
            focus_back();
        } else if (event.key === "Tab") {
            const next = targets[position + (event.shiftKey ? -1 : 1)];
            if (next === undefined) {
                focus_back();
            } else {
                next.focus();
            }
        } else {
            return;
        }
        event.preventDefault();
        event.stopPropagation();
    };
    // Before a dialog that keeps Tab in it.
    document.addEventListener("keydown", on_keydown, {capture: true});
    const on_pointerdown = ({target}: PointerEvent): void => {
        // The user goes elsewhere.
        if (!(target instanceof Node && stack.contains(target))) {
            focus_before = undefined;
        }
    };
    document.addEventListener("pointerdown", on_pointerdown, {capture: true});
    // A press of a toast's button leaves the focus where it is, such as
    // in the field that the user is writing in.
    const on_mousedown = (event: MouseEvent): void => {
        if (event.target instanceof Element && event.target.closest("button") !== null) {
            event.preventDefault();
        }
    };
    stack.addEventListener("mousedown", on_mousedown);
    return () => {
        stack.removeEventListener("mousedown", on_mousedown);
        document.removeEventListener("keydown", on_keydown, {capture: true});
        document.removeEventListener("pointerdown", on_pointerdown, {capture: true});
    };
}

// For each toast that goes, which may have had the focus.
export function keep_focus_of_toast(): void {
    queueMicrotask(() => {
        if (focus_before !== undefined && document.activeElement === document.body) {
            focus_back();
        }
    });
}
