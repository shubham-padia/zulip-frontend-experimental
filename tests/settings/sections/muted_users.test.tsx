import {afterEach, describe, expect, it} from "vitest";

import {MutedUsersSection} from "../../../src/settings/sections/muted_users.tsx";
import {make_app_state} from "../../fixtures/app_state.ts";
import {json_response, stub_fetch_routes, success_response} from "../../fixtures/fetch.ts";
import type {RenderedApp} from "../../fixtures/render_with_app.tsx";
import {render_with_app} from "../../fixtures/render_with_app.tsx";
import {cell_texts, click, settle, type_into} from "../../fixtures/settings_section.ts";

let rendered: RenderedApp | undefined;

afterEach(() => {
    rendered?.dispose();
    rendered = undefined;
});

function render_section(): RenderedApp {
    rendered = render_with_app(() => <MutedUsersSection />, {
        state: make_app_state({
            settings_data: {
                muted_users: [
                    {id: 12, timestamp: 1_700_040_000},
                    {id: 8, timestamp: 1_600_000_000},
                    {id: 99, timestamp: 1_650_000_000},
                ],
            },
        }),
    });
    return rendered;
}

describe("MutedUsersSection", () => {
    it("lists muted users, sorted and filtered", () => {
        const {container} = render_section();
        expect(cell_texts(container, 1)).toEqual([
            "King Hamlet",
            "Othello, the Moor of Venice",
            "Unknown user",
        ]);
        expect(cell_texts(container, 2)).toEqual(["Sep 13, 2020", "Nov 15, 2023", "Apr 15, 2022"]);
        // An inaccessible user has no Unmute button.
        expect(cell_texts(container, 3)).toEqual(["Unmute", "Unmute", ""]);

        click(container.querySelectorAll<HTMLButtonElement>(":scope th button")[1]!);
        expect(cell_texts(container, 1)[0]).toBe("King Hamlet");
        expect(cell_texts(container, 1)[2]).toBe("Othello, the Moor of Venice");

        type_into(container.querySelector<HTMLInputElement>(".settings-filter-input")!, "oth");
        expect(cell_texts(container, 1)).toEqual(["Othello, the Moor of Venice"]);
        type_into(container.querySelector<HTMLInputElement>(".settings-filter-input")!, "nobody");
        expect(container.querySelector(".settings-empty-state")!.textContent).toBe(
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
        click(container.querySelector<HTMLButtonElement>(":scope tbody button")!);
        await settle();
        expect(fetch_mock.mock.calls[0]![1]!.method).toBe("DELETE");
        expect(container.querySelector(".settings-banner")!.textContent).toBe("Not muted");

        fail = false;
        click(container.querySelector<HTMLButtonElement>(":scope tbody button")!);
        await settle();
        expect(container.querySelector(".settings-banner")).toBeNull();

        update((draft) => {
            draft.settings_data["muted_users"] = [];
        });
        expect(container.querySelector(".settings-empty-state")!.textContent).toBe(
            "You have not muted any users yet.",
        );
    });
});
