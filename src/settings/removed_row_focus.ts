// Keeps the focus in a settings table when the row that has it is
// removed, which would leave it nowhere: it goes to the same button of
// the next row, else of the one before, else to what is above the
// table.

import {focusable_elements} from "../focus_trap.ts";

const ROW_SELECTOR = ".settings-table-row";
// What opens over a row and gives the focus back to it.
const LAYER_SELECTOR = "dialog, [role='dialog'], [popover], .popover-menu";

type FocusPlace = {
    control: HTMLElement;
    row: HTMLTableRowElement;
    // The row's place in the table, which the next one takes over.
    row_index: number;
    // The control's place among those of its row, from the last one, as
    // rows differ in what comes before their buttons.
    place_from_end: number;
};

function has_no_focus(root: Document): boolean {
    return root.activeElement === null || root.activeElement === root.body;
}

// A row's controls, without those of its open menu.
function controls_of_row(row: HTMLElement): HTMLElement[] {
    const layer = row.closest(LAYER_SELECTOR);
    return focusable_elements(row).filter((control) => control.closest(LAYER_SELECTOR) === layer);
}

function focus_in_row(row: HTMLElement, place_from_end: number): boolean {
    const controls = controls_of_row(row);
    const control = controls.at(place_from_end) ?? controls[0];
    control?.focus();
    return control !== undefined;
}

// The button that adds to the list, or its filter.
function focus_above(table: HTMLElement): void {
    for (let part = table.parentElement; part !== null; part = part.parentElement) {
        const header = part.querySelector(".settings-list-header-controls");
        if (header !== null) {
            const control =
                header.querySelector<HTMLElement>(".settings-add-button") ??
                header.querySelector<HTMLElement>(".settings-filter-input");
            control?.focus();
            return;
        }
    }
}

// Watches the table's rows until the function it returns is called.
export function keep_focus_in_rows(table: HTMLElement): () => void {
    const root = table.ownerDocument;
    let place: FocusPlace | undefined;

    function on_focusin(event: FocusEvent): void {
        const control = event.target;
        if (
            !(control instanceof HTMLElement) ||
            control.closest(LAYER_SELECTOR)?.contains(table) === false
        ) {
            return;
        }
        const row = control.closest("tr");
        if (row === null || !table.contains(row)) {
            place = undefined;
            return;
        }
        const controls = controls_of_row(row);
        place = {
            control,
            row,
            row_index: row.rowIndex,
            place_from_end: controls.indexOf(control) - controls.length,
        };
    }

    function on_focusout({target}: FocusEvent): void {
        // Unless the control is gone, the user has left it.
        queueMicrotask(() => {
            if (place?.control === target && place?.control.isConnected && has_no_focus(root)) {
                place = undefined;
            }
        });
    }

    const observer = new MutationObserver(() => {
        if (place === undefined) {
            return;
        }
        const {control, row, place_from_end} = place;
        if (row.isConnected) {
            place.row_index = row.rowIndex;
        }
        // While a dialog is open, the focus is to come back.
        if (control.isConnected || !has_no_focus(root)) {
            return;
        }
        const {row_index} = place;
        place = undefined;
        // Only the button is gone, such as when another took its place.
        if (row.isConnected && focus_in_row(row, 0)) {
            return;
        }
        const rows = [...table.querySelectorAll<HTMLTableRowElement>(ROW_SELECTOR)];
        const after = rows.filter((other) => other.rowIndex >= row_index);
        const before = rows.filter((other) => other.rowIndex < row_index).toReversed();
        const has_moved = [...after, ...before].some((other) =>
            focus_in_row(other, place_from_end),
        );
        if (!has_moved) {
            focus_above(table);
        }
    });

    root.addEventListener("focusin", on_focusin);
    root.addEventListener("focusout", on_focusout);
    // All of the page, as the dialogs that ask before a row goes are
    // outside the table.
    observer.observe(root.body, {childList: true, subtree: true});
    return () => {
        root.removeEventListener("focusin", on_focusin);
        root.removeEventListener("focusout", on_focusout);
        observer.disconnect();
    };
}
