// The cursor that the arrow keys move through the left sidebar's rows
// while a filter has the focus, as zulip/zulip's web/src/list_cursor.ts
// and the left_sidebar_cursor of web/src/sidebar_ui.ts (Apache-2.0).
//
// The sidebar's rows are of many kinds, in sections that come and go,
// so the cursor looks them up in the document in the order they show,
// and marks its row with an attribute that no component sets.

const cursor_attribute = "data-row-cursor";

export type RowCursor = {
    // Goes to the first row. The cursor shows only when asked, or once
    // the arrow keys move it.
    reset: (is_visible: boolean) => void;
    clear: () => void;
    // Handles the filter's arrow keys, Enter, which opens the cursor's
    // row, and Tab, which moves the focus to it once it shows. Gives
    // whether the key was one of these.
    handle_key: (event: KeyboardEvent) => boolean;
};

export function create_row_cursor(options: {
    // The rows to move through, as they are now, given the cursor's
    // row, if it has one.
    rows: (from: HTMLElement | undefined) => HTMLElement[];
    // Where the cursor starts.
    first_row: (rows: HTMLElement[]) => HTMLElement | undefined;
    open: (row: HTMLElement) => void;
    // Where the cursor's row scrolls to: the center of the list, or
    // only as far as it takes to show it.
    scroll_to: "center" | "nearest";
}): RowCursor {
    let current: HTMLElement | undefined;
    let is_visible = false;

    function go_to(row: HTMLElement | undefined): void {
        current?.removeAttribute(cursor_attribute);
        current = row;
        if (row !== undefined && is_visible) {
            row.setAttribute(cursor_attribute, "");
            row.scrollIntoView({block: options.scroll_to});
        }
    }

    // A row that the list lost gives way to the first one.
    function ensure_row(rows: HTMLElement[]): HTMLElement | undefined {
        if (current === undefined || !rows.includes(current)) {
            go_to(options.first_row(rows));
        }
        return current;
    }

    function step(direction: 1 | -1): void {
        const rows = options.rows(current);
        const row = ensure_row(rows);
        // The first press shows the cursor where it is.
        if (!is_visible) {
            is_visible = true;
            go_to(row);
            return;
        }
        const next = row === undefined ? undefined : rows[rows.indexOf(row) + direction];
        if (next !== undefined) {
            go_to(next);
        }
    }

    return {
        reset(visible) {
            is_visible = visible;
            go_to(options.first_row(options.rows(current)));
        },
        clear() {
            is_visible = false;
            go_to(undefined);
        },
        handle_key(event) {
            if (event.isComposing || event.altKey || event.ctrlKey || event.metaKey) {
                return false;
            }
            switch (event.key) {
                case "ArrowDown":
                case "ArrowUp":
                    event.preventDefault();
                    step(event.key === "ArrowDown" ? 1 : -1);
                    return true;
                case "Enter": {
                    event.preventDefault();
                    const row = ensure_row(options.rows(current));
                    if (row !== undefined) {
                        options.open(row);
                    }
                    return true;
                }
                case "Tab": {
                    if (!is_visible || event.shiftKey) {
                        return false;
                    }
                    const row = ensure_row(options.rows(current));
                    if (row === undefined) {
                        return false;
                    }
                    event.preventDefault();
                    row.focus();
                    return true;
                }
            }
            return false;
        },
    };
}
