import {afterEach, beforeEach, describe, expect, it} from "vitest";

import {SettingsSortButton} from "../../../src/settings/controls/settings_sort_button.tsx";
import {create_table_sort} from "../../../src/settings/sections/table_sort.ts";
import {make_app_state} from "../../fixtures/app_state.ts";
import {stub_popover_api} from "../../fixtures/popover.ts";
import type {RenderedApp} from "../../fixtures/render_with_app.tsx";
import {render_with_app} from "../../fixtures/render_with_app.tsx";
import {choose_sort, open_sort_menu} from "../../fixtures/rich_rows.ts";
import {click} from "../../fixtures/settings_section.ts";

let rendered: RenderedApp | undefined;

beforeEach(stub_popover_api);

afterEach(() => {
    rendered?.dispose();
    rendered = undefined;
});

function render_button(has_size: boolean): HTMLElement {
    rendered = render_with_app(
        () => {
            const sort = create_table_sort<"name" | "size">("name");
            return (
                <SettingsSortButton
                    columns={[
                        {label: "Name", sort: sort.column("name")},
                        ...(has_size ? [{label: "Size", sort: sort.column("size")}] : []),
                        {label: "Actions"},
                    ]}
                />
            );
        },
        {state: make_app_state()},
    );
    return rendered.container;
}

// What the menu checks, which it then closes.
function checked(container: HTMLElement): string[] {
    const menu = open_sort_menu(container);
    const checked_items = [...menu.querySelectorAll("[aria-checked=true]")];
    click(container.querySelector<HTMLElement>(".settings-sort-button")!);
    return checked_items.map((item) => item.textContent);
}

describe("SettingsSortButton", () => {
    it("says and changes what a table is sorted by, and in which order", () => {
        const container = render_button(true);
        expect(checked(container)).toEqual(["Name", "Ascending"]);
        // The current choice changes nothing.
        choose_sort(container, "Ascending");
        expect(checked(container)).toEqual(["Name", "Ascending"]);
        choose_sort(container, "Descending");
        expect(checked(container)).toEqual(["Name", "Descending"]);
        choose_sort(container, "Size");
        expect(checked(container)).toEqual(["Size", "Ascending"]);
    });

    it("offers only the order where a table has one sort", () => {
        const container = render_button(false);
        expect(checked(container)).toEqual(["Ascending"]);
        expect(open_sort_menu(container).textContent).not.toContain("Name");
    });
});
