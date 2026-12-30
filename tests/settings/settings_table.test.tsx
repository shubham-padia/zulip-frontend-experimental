import {afterEach, expect, it} from "vitest";

import {create_table_sort} from "../../src/settings/sections/table_sort.ts";
import {SettingsTable} from "../../src/settings/settings_table.tsx";
import type {RenderedApp} from "../fixtures/render_with_app.tsx";
import {render_with_app} from "../fixtures/render_with_app.tsx";
import {click, settle} from "../fixtures/settings_section.ts";

let rendered: RenderedApp | undefined;

afterEach(() => {
    rendered?.dispose();
    rendered = undefined;
});

function render_table(rich_rows: boolean): HTMLElement {
    rendered = render_with_app(() => {
        const sort = create_table_sort<"name" | "email">("name");
        return (
            <SettingsTable
                label="People"
                rich_rows={rich_rows}
                has_rows
                columns={[
                    {
                        label: "Name",
                        sort: sort.column("name"),
                        other_sorts: [{label: "Email", sort: sort.column("email")}],
                    },
                    {label: "Actions"},
                ]}
            >
                <tr />
            </SettingsTable>
        );
    });
    return rendered.container;
}

it("sorts by all that a column shows, from the first row", async () => {
    const container = render_table(false);
    const header = container.querySelector("th")!;
    const [by_name, by_email] = header.querySelectorAll("button");
    expect(header.textContent).toBe("Name↑Email");
    const wrapper = container.querySelector(".settings-table-wrapper")!;
    wrapper.scrollTop = 100;
    click(by_email!);
    await settle();
    expect(header.textContent).toBe("NameEmail↑");
    expect(wrapper.scrollTop).toBe(0);
    click(by_name!);
    click(by_name!);
    expect(header.ariaSort).toBe("descending");
});

it("keeps the headers of rich rows for screen readers", () => {
    const container = render_table(true);
    expect(container.querySelector("thead")!.className).toBe("visually-hidden");
    expect(container.querySelector("th")!.ariaSort).toBe("ascending");
    expect(container.querySelector(":scope th button")).toBeNull();
});
