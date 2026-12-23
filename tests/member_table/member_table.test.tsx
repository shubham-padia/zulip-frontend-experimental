import {createSignal, flush} from "solid-js";
import {afterEach, describe, expect, it} from "vitest";

import {MemberTable} from "../../src/member_table/member_table.tsx";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_user_group} from "../fixtures/example_group.ts";
import {make_user} from "../fixtures/example_user.ts";
import type {RenderedApp} from "../fixtures/render_with_app.tsx";
import {render_with_app} from "../fixtures/render_with_app.tsx";

let rendered: RenderedApp | undefined;

afterEach(() => {
    rendered?.dispose();
    rendered = undefined;
});

function render_table(user_ids: number[]): {
    names: () => string[];
    sort_by: (label: string) => void;
    set_filter: (filter: string) => void;
    empty_message: () => string | undefined;
} {
    const [filter, set_filter] = createSignal("");
    rendered = render_with_app(
        () => (
            <MemberTable
                label="Members"
                group_ids={[25]}
                user_ids={user_ids}
                filter={filter()}
                empty_message="No members."
                no_match_message="No matches."
                remove_label="Remove"
                can_remove={() => false}
                on_remove={() => undefined}
            />
        ),
        {
            state: make_app_state({
                users: {
                    8: make_user({user_id: 8, full_name: "Zoe", delivery_email: "a@zulip.com"}),
                    11: make_user({user_id: 11, full_name: "Iago", delivery_email: "i@zulip.com"}),
                    12: make_user({user_id: 12, full_name: "Aaron", delivery_email: "z@zulip.com"}),
                },
                user_groups: {25: make_user_group({id: 25, name: "leadership"})},
            }),
        },
    );
    const {container} = rendered;
    return {
        names: () =>
            [...container.querySelectorAll(".member-table-name")].map((name) => name.textContent),
        sort_by(label) {
            [...container.querySelectorAll<HTMLButtonElement>(".settings-table-sort-button")]
                .find((button) => button.textContent.startsWith(label))!
                .click();
            flush();
        },
        set_filter(text) {
            set_filter(text);
            flush();
        },
        empty_message: () => container.querySelector(".settings-empty-state")?.textContent,
    };
}

describe("MemberTable", () => {
    it("starts with groups and the current user, and sorts by a column", () => {
        const table = render_table([8, 11, 12, 99]);
        expect(table.names()).toEqual(["leadership", "Iago(you)", "Aaron", "Zoe", "Unknown user"]);
        table.sort_by("Name");
        expect(table.names()).toEqual(["Aaron", "Iago(you)", "leadership", "Unknown user", "Zoe"]);
        table.sort_by("Email");
        // Groups, which have no email, come last.
        expect(table.names()).toEqual(["Unknown user", "Zoe", "Iago(you)", "Aaron", "leadership"]);
        table.sort_by("Email");
        expect(table.names()[0]).toBe("leadership");
    });

    it("filters by name and email", () => {
        const table = render_table([8, 11, 12]);
        table.set_filter("lead");
        expect(table.names()).toEqual(["leadership"]);
        table.set_filter("z@zulip");
        expect(table.names()).toEqual(["Aaron"]);
        table.set_filter("nobody");
        expect(table.names()).toEqual([]);
        expect(table.empty_message()).toBe("No matches.");
    });
});
