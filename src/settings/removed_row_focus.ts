// Keeps the focus in a settings table or list when the row that has it
// is removed, which would leave it nowhere: it goes to the same button
// of the next row, else of the one before, else to what is above the
// rows.

import {focusable_elements} from "../focus_trap.ts";

const ROW_SELECTOR = ".settings-table-row, .folder-channel";
// What is above the rows, and the controls in it that take the focus,
// the best first.
const HEADER_SELECTOR = ".settings-list-header-controls, .folder-channels-header";
const HEADER_CONTROL_SELECTORS = [
    ".settings-add-button",
    ".settings-filter-input",
    ".settings-dropdown-button",
];
// What opens over a row and gives the focus back to it.
const LAYER_SELECTOR = "dialog, [role='dialog'], [popover], .popover-menu";

type FocusPlace = {
    control: HTMLElement;
    row: HTMLElement;
    // What the row is directly in.
    rows_parent: HTMLElement;
    // The row's place in there, which the next one takes over.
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
function focus_above(container: HTMLElement): void {
    for (let part = container.parentElement; part !== null; part = part.parentElement) {
        const header = part.querySelector(HEADER_SELECTOR);
        if (header !== null) {
            HEADER_CONTROL_SELECTORS.map((selector) => header.querySelector<HTMLElement>(selector))
                .find((control) => control !== null)
                ?.focus();
            return;
        }
    }
}

// Watches the rows in an element until the function it returns is called.
export function keep_focus_in_rows(container: HTMLElement): () => void {
    const root = container.ownerDocument;
    let place: FocusPlace | undefined;

    function on_focusin(event: FocusEvent): void {
        const control = event.target;
        if (
            !(control instanceof HTMLElement) ||
            control.closest(LAYER_SELECTOR)?.contains(container) === false
        ) {
            return;
        }
        const row = control.closest<HTMLElement>("tr, .folder-channel");
        const rows_parent = row?.parentElement;
        if (row === null || !rows_parent || !container.contains(row)) {
            place = undefined;
            return;
        }
        const controls = controls_of_row(row);
        place = {
            control,
            row,
            rows_parent,
            row_index: [...rows_parent.children].indexOf(row),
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
        const {control, row, rows_parent, place_from_end} = place;
        if (row.isConnected) {
            place.row_index = [...rows_parent.children].indexOf(row);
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
        const rows = rows_parent.isConnected ? [...rows_parent.children] : [];
        const has_moved = [...rows.slice(row_index), ...rows.slice(0, row_index).toReversed()].some(
            (other) =>
                other instanceof HTMLElement &&
                other.matches(ROW_SELECTOR) &&
                focus_in_row(other, place_from_end),
        );
        if (!has_moved) {
            focus_above(container);
        }
    });

    root.addEventListener("focusin", on_focusin);
    root.addEventListener("focusout", on_focusout);
    // All of the page, as the dialogs that ask before a row goes are
    // outside the rows.
    observer.observe(root.body, {childList: true, subtree: true});
    return () => {
        root.removeEventListener("focusin", on_focusin);
        root.removeEventListener("focusout", on_focusout);
        observer.disconnect();
    };
}
