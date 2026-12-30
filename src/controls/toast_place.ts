// Where toasts go: just above the message box, open or closed, and
// centered on it. Above a box that leaves no room, they stay in the
// window, over the title rather than over what the user writes. In a
// view without a box, they are at the end of the view. Over a
// dialog or the settings, just above its row of buttons, or else at its
// end.

import {open_dialog} from "../focus_trap.ts";

// The space between the toasts and the buttons, as toast.css has above
// the message box, and the end of a dialog without buttons.
const GAP_PX = 8;
const ABOVE_END_PX = 16;

// The rows of buttons at the end of the dialogs, the overlays' forms,
// the profile and the lightbox.
const BUTTON_ROW_SELECTOR =
    ".dialog-footer, .create-channel-actions, .user-profile-manage-footer, .user-profile-error-buttons, .lightbox-foot";

function is_visible(rect: DOMRect): boolean {
    return rect.height > 0;
}

// What is open over the message box. The search only drops down from
// the top.
function open_window(): Element | undefined {
    const dialog = open_dialog(document);
    return dialog === undefined
        ? (document.querySelector("[aria-modal='true']") ?? undefined)
        : dialog.classList.contains("search-window")
          ? undefined
          : dialog;
}

// Where the toasts end in it.
function bottom_in_window(element: Element, rect: DOMRect): number {
    const rows = [...element.querySelectorAll(BUTTON_ROW_SELECTOR)]
        .map((row) => row.getBoundingClientRect())
        // One can be scrolled out of view.
        .filter((row) => is_visible(row) && row.top < rect.bottom);
    const last = rows.at(-1);
    return last === undefined ? rect.bottom - ABOVE_END_PX : last.top - GAP_PX;
}

function visible_rect(selector: string): DOMRect | undefined {
    const rect = document.querySelector(selector)?.getBoundingClientRect();
    return rect !== undefined && is_visible(rect) ? rect : undefined;
}

// Keeps the toasts there, until the returned function is called.
export function follow_message_box(stack: HTMLElement): () => void {
    const page = document.documentElement;
    function center_on(across: DOMRect): void {
        stack.style.setProperty("left", `${across.left}px`);
        stack.style.setProperty("right", `${window.innerWidth - across.right}px`);
    }
    function place(): void {
        page.style.setProperty("--height-of-toasts", `${stack.offsetHeight}px`);
        const covering = open_window();
        if (covering !== undefined) {
            const rect = covering.getBoundingClientRect();
            center_on(rect);
            stack.style.setProperty(
                "bottom",
                `${window.innerHeight - bottom_in_window(covering, rect)}px`,
            );
            return;
        }
        stack.style.removeProperty("bottom");
        const box = visible_rect(".compose-area");
        const column = visible_rect(".app-main-column");
        const across = box ?? column;
        if (across !== undefined) {
            center_on(across);
        }
        const top_of_box = box && Math.max(box.top, stack.offsetHeight + GAP_PX);
        const bottom = top_of_box ?? column?.bottom;
        if (bottom !== undefined) {
            stack.style.setProperty("--height-below-toasts", `${window.innerHeight - bottom}px`);
        }
    }
    // The box of the next view is there a frame after the URL changes.
    let frame: number | undefined;
    function place_soon(): void {
        frame ??= requestAnimationFrame(() => {
            frame = undefined;
            observe();
            place();
        });
    }
    // The unit tests' jsdom has none.
    const observer =
        typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(place_soon);
    // An element that is observed already stays so.
    function observe(): void {
        for (const element of [
            stack,
            ...document.querySelectorAll(
                ".compose-area, .app-main-column, dialog[open], [aria-modal='true']",
            ),
        ]) {
            observer?.observe(element);
        }
    }
    observe();
    place();
    // A dialog that opens, closes or shows another form, and the end of
    // the movement that it opens with.
    const changes = new MutationObserver(place_soon);
    changes.observe(document.body, {attributeFilter: ["open"], childList: true, subtree: true});
    document.addEventListener("animationend", place_soon, {capture: true});
    window.addEventListener("hashchange", place_soon);
    window.addEventListener("resize", place_soon);
    return () => {
        observer?.disconnect();
        changes.disconnect();
        document.removeEventListener("animationend", place_soon, {capture: true});
        window.removeEventListener("hashchange", place_soon);
        window.removeEventListener("resize", place_soon);
        if (frame !== undefined) {
            cancelAnimationFrame(frame);
        }
        page.style.removeProperty("--height-of-toasts");
    };
}
