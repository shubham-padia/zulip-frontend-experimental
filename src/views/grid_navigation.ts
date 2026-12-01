// Arrow key navigation of Inbox and Recent conversations, as the web
// app's inbox_ui.change_focused_element and
// recent_view_ui.change_focused_element: up and down move between
// rows, left and right between a row's columns, and the vim keys do
// the same. A row is an element with data-nav-row, whose columns are
// its focusable descendants with data-nav-col. Moving up or down
// keeps to the column of the same name, if the rows name them, or
// else to the same position.

export type GridKey = "up" | "down" | "left" | "right";

// The key's direction, or undefined for another key. The vim keys
// count only outside text fields, and keys with a modifier never.
export function grid_key_of(event: KeyboardEvent): GridKey | undefined {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) {
        return undefined;
    }
    const in_text_field =
        event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement;
    switch (event.key) {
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
    switch (event.key) {
        case "k":
            return "up";
        case "j":
            return "down";
        case "h":
            return "left";
        case "l":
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

function columns_of(row: HTMLElement): HTMLElement[] {
    return [...row.querySelectorAll<HTMLElement>("[data-nav-col]")];
}

// Focuses a row's column, by default the one with data-nav-default,
// or the first.
export function focus_row(row: HTMLElement, column?: number): void {
    const columns = columns_of(row);
    const index =
        column ??
        Math.max(
            0,
            columns.findIndex((col) => col.hasAttribute("data-nav-default")),
        );
    const target = columns[Math.min(index, columns.length - 1)];
    target?.focus();
    target?.scrollIntoView({block: "nearest"});
}

// Moves the focus within the rows, from the focused element. Returns
// false when the focus is in no row, or up from the first row, for
// the caller to handle.
export function move_grid_focus(container: HTMLElement, key: GridKey): boolean {
    const rows = navigable_rows(container);
    const active = document.activeElement;
    const row =
        active instanceof HTMLElement ? active.closest<HTMLElement>("[data-nav-row]") : null;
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
            focus_row(previous, column_in(previous));
            return true;
        }
        case "down": {
            const next = rows[row_index + 1];
            if (next !== undefined) {
                focus_row(next, column_in(next));
            }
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

// The first row's first column, if there is a row.
export function focus_first_row(container: HTMLElement): void {
    const first = navigable_rows(container)[0];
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
// box go to the rows; up from the first row goes to the search box.
// Returns whether the key was handled, after preventing its default.
export function handle_view_keydown(event: KeyboardEvent, container: HTMLElement): boolean {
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
            focus_first_row(container);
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
    if (key === undefined || target.closest("[data-nav-row]") === null) {
        return false;
    }
    event.preventDefault();
    if (!move_grid_focus(container, key) && key === "up") {
        tools.find((tool) => is_text_input(tool))?.focus();
    }
    return true;
}
