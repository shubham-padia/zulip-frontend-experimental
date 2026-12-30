import {afterEach, beforeEach, describe, expect, it} from "vitest";

import {MutedUsersSection} from "../../../src/settings/sections/muted_users.tsx";
import {make_app_state} from "../../fixtures/app_state.ts";
import {json_response, stub_fetch_routes, success_response} from "../../fixtures/fetch.ts";
import {stub_popover_api} from "../../fixtures/popover.ts";
import type {RenderedApp} from "../../fixtures/render_with_app.tsx";
import {render_with_app} from "../../fixtures/render_with_app.tsx";
import {choose_sort, row_details, row_names} from "../../fixtures/rich_rows.ts";
import {cell_texts, click, settle, type_into} from "../../fixtures/settings_section.ts";

let rendered: RenderedApp | undefined;

beforeEach(stub_popover_api);

afterEach(() => {
    rendered?.dispose();
    rendered = undefined;
});

function render_section(): RenderedApp {
    rendered = render_with_app(() => <MutedUsersSection />, {
        state: make_app_state({
            muted_users: {12: 1_700_040_000, 8: 1_600_000_000, 99: 1_650_000_000},
        }),
    });
    return rendered;
}

describe("MutedUsersSection", () => {
    it("lists muted users, sorted and filtered", () => {
        const {container} = render_section();
        expect(row_names(container)).toEqual([
            "King Hamlet",
            "Othello, the Moor of Venice",
            "Unknown user",
        ]);
        expect(row_details(container)).toEqual([
            "Muted Sep 13, 2020",
            "Muted Nov 15, 2023",
            "Muted Apr 15, 2022",
        ]);
        // An inaccessible user has no Unmute button.
        expect(cell_texts(container, 2)).toEqual(["Unmute", "Unmute", ""]);

        choose_sort(container, "Date muted");
        expect(row_names(container)[0]).toBe("King Hamlet");
        expect(row_names(container)[2]).toBe("Othello, the Moor of Venice");

        type_into(container.querySelector<HTMLInputElement>(".settings-filter-input")!, "oth");
        expect(row_names(container)).toEqual(["Othello, the Moor of Venice"]);
        type_into(container.querySelector<HTMLInputElement>(".settings-filter-input")!, "nobody");
        expect(container.querySelector(".empty-list-text")!.textContent).toBe(
            "No users match your current filter.",
        );
    });

    it("unmutes, shows errors, and updates from events", async () => {
        let fail = true;
        const routes = {
            "/json/users/me/muted_users/8": () =>
                fail
                    ? json_response(400, {result: "error", msg: "Not muted", code: "BAD_REQUEST"})
                    : success_response({}),
        };
        const fetch_mock = stub_fetch_routes(routes);
        const {container, update} = render_section();
        click(
            container.querySelector<HTMLButtonElement>(
                ":scope tbody .settings-table-actions button",
            )!,
        );
        await settle();
        expect(fetch_mock.mock.calls[0]![1]!.method).toBe("DELETE");
        expect(container.querySelector(".settings-banner")!.textContent).toBe(
            "Could not unmute King Hamlet: Not muted",
        );

        fail = false;
        click(
            container.querySelector<HTMLButtonElement>(
                ":scope tbody .settings-table-actions button",
            )!,
        );
        await settle();
        expect(container.querySelector(".settings-banner")).toBeNull();

        update((draft) => {
            draft.muted_users = {};
        });
        expect(container.querySelector(".empty-list-text")!.textContent).toBe(
            "You have not muted any users yet.",
        );
    });
});
