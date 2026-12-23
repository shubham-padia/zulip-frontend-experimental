// Tab and Shift+Tab in Inbox and Recent conversations, as the web
// app's inbox_ui.change_focused_element and
// recent_view_ui.change_focused_element. The browser moves the focus
// through the view's filters, search box and rows, in their order on
// the page, and the arrow keys go on from where Tab left the focus.
// Only the first press, with nothing focused yet, as when the view
// opens, goes into the view: to its first row, or for Recent
// conversations with no rows, to its search box.

import {onSettled} from "solid-js";

import {hotkey_priority, use_hotkeys} from "../hotkeys/hotkey_dispatcher.ts";

import {focus_first_row, grid_key_of, navigable_rows} from "./grid_navigation.ts";

// What the first Tab does in a view with no rows: Inbox keeps the
// focus where it is, and Recent conversations focuses its search
// box.
export type EmptyViewTab = "stay" | "search";

// Handles Tab or Shift+Tab with nothing focused in the view's
// container. Returns whether it handled the key; otherwise the
// browser moves the focus.
export function tab_into_view(
    container: HTMLElement,
    event: KeyboardEvent,
    when_empty: EmptyViewTab,
): boolean {
    if (event.target !== document.body) {
        return false;
    }
    if (navigable_rows(container).length > 0) {
        focus_first_row(container);
        return true;
    }
    if (when_empty === "search") {
        container.querySelector<HTMLInputElement>("input[type='text'][data-nav-tool]")?.focus();
    }
    return true;
}

// Registers Tab and Shift+Tab for a view while it is mounted.
export function use_view_tab_focus(
    view: () => HTMLElement | undefined,
    when_empty: EmptyViewTab,
): void {
    use_hotkeys({
        keys: ["Tab", "Shift+Tab"],
        priority: hotkey_priority.app,
        run(_key, event) {
            const container = view();
            return container !== undefined && tab_into_view(container, event, when_empty);
        },
    });
}

// With nothing focused, as when a view opens, the up and down arrow
// keys start at its first row, or at the first row that matches the
// selector. With no rows, they go to empty_view_tool, if given.
export function use_view_arrow_focus(
    view: () => HTMLElement | undefined,
    row_selector?: string,
    empty_view_tool?: string,
): void {
    onSettled(() => {
        const on_document_keydown = (event: KeyboardEvent): void => {
            const container = view();
            const key = grid_key_of(event);
            if (
                container !== undefined &&
                event.target === document.body &&
                (key === "down" || key === "up")
            ) {
                event.preventDefault();
                if (empty_view_tool !== undefined && navigable_rows(container).length === 0) {
                    container.querySelector<HTMLElement>(empty_view_tool)?.focus();
                    return;
                }
                focus_first_row(container, row_selector);
            }
        };
        document.addEventListener("keydown", on_document_keydown);
        return () => {
            document.removeEventListener("keydown", on_document_keydown);
        };
    });
}
