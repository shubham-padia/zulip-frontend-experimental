// Moving the focus between the rows of a list with the arrow keys, as
// the web app's handle_buddy_list_arrow_navigation and
// handle_left_sidebar_arrow_navigation.

// Handles a keydown inside the list. From a control beside a row, in
// the same item, the focus moves as from the row; from anything else
// in the list, it moves to the closest row in that direction, and from
// the list itself to its first or last row.
export function move_focus_with_arrow_key(
    event: KeyboardEvent & {currentTarget: HTMLElement},
    options: {
        rows: HTMLElement[];
        // The row of the item that holds the element, if any.
        row_beside: (element: HTMLElement) => HTMLElement | null | undefined;
    },
): void {
    if (
        (event.key !== "ArrowDown" && event.key !== "ArrowUp") ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey
    ) {
        return;
    }
    const active = document.activeElement;
    if (!(active instanceof HTMLElement) || !event.currentTarget.contains(active)) {
        return;
    }
    const {rows} = options;
    const is_down = event.key === "ArrowDown";
    const current_row = options.row_beside(active);
    let target: HTMLElement | undefined;
    if (current_row !== null && current_row !== undefined) {
        target = rows[rows.indexOf(current_row) + (is_down ? 1 : -1)];
    } else if (active === event.currentTarget) {
        target = is_down ? rows[0] : rows.at(-1);
    } else {
        // Rows before the focused element compare as -1, after as 1.
        const active_range = document.createRange();
        active_range.selectNode(active);
        // From a section header or a link, to the next row.
        target = is_down
            ? rows.find((row) => active_range.comparePoint(row, 0) > 0)
            : rows.findLast((row) => active_range.comparePoint(row, 0) < 0);
    }
    if (target !== undefined) {
        event.preventDefault();
        event.stopPropagation();
        target.focus();
    }
}
