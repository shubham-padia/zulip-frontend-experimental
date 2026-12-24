// Arrow key navigation of Inbox and Recent conversations, as the web
// app's inbox_ui.change_focused_element and
// recent_view_ui.change_focused_element: up and down move between
// rows, left and right between a row's columns, Page Up and Page
// Down by a page of rows, and the vim keys do the same. A row is an element with data-nav-row, whose columns are
// its focusable descendants with data-nav-col. Moving up or down
// keeps to the column of the same name, if the rows name them, or
// else to the same position.

import {has_mac_keyboard} from "../compose/compose_textarea.ts";
import {hotkey_name} from "../hotkeys/hotkey_name.ts";
import {reading_order_key} from "../layout/page_direction.ts";

import {draw_rows_near} from "./lazy_rows.tsx";

export type GridKey = "up" | "down" | "left" | "right" | "page_up" | "page_down";

// The key's direction, or undefined for another key. "left" and
// "right" are towards the start and the end of the row, whichever
// way the page's language runs. The page and vim keys
// count only outside text fields, and keys with a modifier never.
export function grid_key_of(event: KeyboardEvent): GridKey | undefined {
    const key = hotkey_name(event, has_mac_keyboard());
    const in_text_field =
        event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement;
    // Shift with the arrow keys selects text there.
    if (key === undefined || (in_text_field && event.shiftKey)) {
        return undefined;
    }
    switch (reading_order_key(key)) {
        case "ArrowUp":
            return "up";
        case "ArrowDown":
            return "down";
        case "ArrowLeft":
            return "left";
        case "ArrowRight":
            return "right";
    }
    if (in_text_field) {
        return undefined;
    }
    switch (key) {
        case "PageUp":
            return "page_up";
        case "PageDown":
            return "page_down";
        case "K":
            return "up";
        case "J":
            return "down";
        case "H":
            return "left";
        case "L":
            return "right";
    }
    return undefined;
}

// The rows that can take focus: not in a collapsed section, which
// is inert.
export function navigable_rows(container: HTMLElement): HTMLElement[] {
    return [...container.querySelectorAll<HTMLElement>("[data-nav-row]")].filter(
        (row) => row.closest("[inert]") === null,
    );
}

// A row's columns, leaving out those a narrow screen hides. jsdom
// has no checkVisibility.
export function columns_of(row: HTMLElement): HTMLElement[] {
    return [...row.querySelectorAll<HTMLElement>("[data-nav-col]")].filter(
        (column) => !("checkVisibility" in column) || column.checkVisibility(),
    );
}

// Focuses a row's column, by default the one with data-nav-default,
// or the first. Scrolls to it unless told not to.
export function focus_row(
    row: HTMLElement,
    {column, scroll = true}: {column?: number | undefined; scroll?: boolean} = {},
): void {
    const columns = columns_of(row);
    const index =
        column ??
        Math.max(
            0,
            columns.findIndex((col) => col.hasAttribute("data-nav-default")),
        );
    const target = columns[Math.min(index, columns.length - 1)];
    if (!scroll) {
        target?.focus({preventScroll: true});
        return;
    }
    target?.focus();
    target?.scrollIntoView({block: "nearest"});
}

// The row a page of the container's height above or below a row, or
// the first or last row, as the web app's page_up_navigation and
// page_down_navigation.
function row_a_page_away(
    rows: HTMLElement[],
    index: number,
    key: "page_up" | "page_down",
    page_height: number,
): HTMLElement {
    const step = key === "page_up" ? -1 : 1;
    const top = rows[index]!.getBoundingClientRect().top;
    let target = index;
    while (rows[target + step] !== undefined) {
        target += step;
        if (Math.abs(rows[target]!.getBoundingClientRect().top - top) >= page_height) {
            break;
        }
    }
    return rows[target]!;
}

// Moves the focus within the rows, from the focused element. Returns
// false when the focus is in no row, or up from the first row, for
// the caller to handle.
export function move_grid_focus(container: HTMLElement, key: GridKey): boolean {
    const active = document.activeElement;
    const row =
        active instanceof HTMLElement ? active.closest<HTMLElement>("[data-nav-row]") : null;
    if (row !== null && key !== "left" && key !== "right") {
        // Past the furthest row that a page goes to, which is one
        // that starts below the page's end.
        draw_rows_near(container, row, 1.5 * container.clientHeight);
    }
    const rows = navigable_rows(container);
    const row_index = row === null ? -1 : rows.indexOf(row);
    if (row === null || row_index === -1 || !(active instanceof HTMLElement)) {
        return false;
    }
    const columns = columns_of(row);
    const column = Math.max(0, columns.indexOf(active));
    const column_in = (target: HTMLElement): number | undefined => {
        const name = active.dataset["navCol"] ?? "";
        if (name === "") {
            return column;
        }
        const index = columns_of(target).findIndex((col) => col.dataset["navCol"] === name);
        return index === -1 ? undefined : index;
    };
    switch (key) {
        case "up": {
            const previous = rows[row_index - 1];
            if (previous === undefined) {
                return false;
            }
            focus_row(previous, {column: column_in(previous)});
            return true;
        }
        case "down": {
            const next = rows[row_index + 1];
            if (next !== undefined) {
                focus_row(next, {column: column_in(next)});
            }
            return true;
        }
        case "page_up":
        case "page_down": {
            const target = row_a_page_away(rows, row_index, key, container.clientHeight);
            focus_row(target, {column: column_in(target)});
            return true;
        }
        case "left":
            // As in the web app, the focus wraps around the row.
            columns.at((column - 1) % columns.length)?.focus();
            return true;
    }
    columns[(column + 1) % columns.length]?.focus();
    return true;
}

// The first row's first column, if there is a row: the first that
// matches row_selector, if given and any does.
export function focus_first_row(container: HTMLElement, row_selector?: string): void {
    const rows = navigable_rows(container);
    const first =
        (row_selector === undefined ? undefined : rows.find((row) => row.matches(row_selector))) ??
        rows[0];
    if (first !== undefined) {
        focus_row(first);
    }
}

function is_text_input(element: EventTarget | null): element is HTMLInputElement {
    return element instanceof HTMLInputElement && element.type === "text";
}

// Handles a key in a view whose tools (filters and the search box)
// carry data-nav-tool, above rows as for move_grid_focus. As in the
// web app, left and right move between the tools, leaving the search
// box only from the ends of its text; down and Escape in the search
// box go to the rows, to last_row if there is one; up from the first
// row goes to the search box, or to the tool that up_to selects.
// Returns whether the key was handled, after preventing its default.
export function handle_view_keydown(
    event: KeyboardEvent,
    container: HTMLElement,
    options: {up_to?: string; last_row?: () => HTMLElement | undefined} = {},
): boolean {
    const target = event.target;
    // A menu handles its own keys.
    if (!(target instanceof HTMLElement) || target.closest("[popover]") !== null) {
        return false;
    }
    const key = grid_key_of(event);
    const tools = [...container.querySelectorAll<HTMLElement>("[data-nav-tool]")];
    const tool_index = tools.indexOf(target);
    if (tool_index !== -1) {
        if (key === "down" || (event.key === "Escape" && is_text_input(target))) {
            event.preventDefault();
            const last_row = options.last_row?.();
            if (last_row === undefined) {
                focus_first_row(container);
            } else {
                focus_row(last_row);
            }
            return true;
        }
        if (key !== "left" && key !== "right") {
            return false;
        }
        if (
            is_text_input(target) &&
            (key === "left"
                ? target.selectionStart !== 0 || target.selectionEnd !== 0
                : target.selectionEnd !== target.value.length)
        ) {
            return false;
        }
        event.preventDefault();
        const step = key === "left" ? -1 : 1;
        tools.at((tool_index + step) % tools.length)?.focus();
        return true;
    }
    if (target.closest("[data-nav-row]") === null) {
        return false;
    }
    // As in the web app, Shift changes nothing for Enter, where the
    // browser would open a link in a new window.
    if (event.key === "Enter" && event.shiftKey && target instanceof HTMLAnchorElement) {
        event.preventDefault();
        target.click();
        return true;
    }
    if (key === undefined) {
        return false;
    }
    event.preventDefault();
    if (!move_grid_focus(container, key) && key === "up") {
        const up_to = options.up_to;
        tools
            .find((tool) => (up_to === undefined ? is_text_input(tool) : tool.matches(up_to)))
            ?.focus();
    }
    return true;
}
