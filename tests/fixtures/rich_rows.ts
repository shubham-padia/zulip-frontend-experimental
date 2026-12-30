// Reads the settings tables without column headers, and presses their
// menus as a user does. Tests that use the menus need stub_popover_api.

import {click} from "./settings_section.ts";

function texts(container: ParentNode, selector: string): string[] {
    return [...container.querySelectorAll(selector)].map((element) => element.textContent ?? "");
}

export function row_names(container: ParentNode): string[] {
    return texts(container, ":scope tbody .rich-row-name");
}

export function row_details(container: ParentNode): string[] {
    return texts(container, ":scope tbody .rich-row-detail");
}

// The first row whose text has `text`.
export function row_with(container: ParentNode, text: string): HTMLElement {
    const found = [...container.querySelectorAll<HTMLElement>(":scope tbody tr")].find((row) =>
        row.textContent.includes(text),
    );
    if (found === undefined) {
        throw new Error(`No row with ${text}`);
    }
    return found;
}

export function open_row_menu(row: HTMLElement): HTMLElement {
    click(row.querySelector<HTMLElement>(".row-menu-button")!);
    return row.querySelector<HTMLElement>(".row-menu")!;
}

export function menu_item(menu: HTMLElement, label: string): HTMLButtonElement {
    const found = [
        ...menu.querySelectorAll<HTMLButtonElement>("[role=menuitem], [role=menuitemradio]"),
    ].find((item) => item.textContent === label);
    if (found === undefined) {
        throw new Error(`No menu item ${label}`);
    }
    return found;
}

export function open_sort_menu(container: ParentNode): HTMLElement {
    click(container.querySelector<HTMLElement>(".settings-sort-button")!);
    return container.querySelector<HTMLElement>(".settings-sort-menu")!;
}

// Presses "Name" or "Descending" in the menu, which closes it.
export function choose_sort(container: ParentNode, label: string): void {
    click(menu_item(open_sort_menu(container), label));
}
