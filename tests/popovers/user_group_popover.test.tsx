import {flush} from "solid-js";
import {afterEach, beforeEach, describe, expect, it} from "vitest";

import {PopoverLayer} from "../../src/popovers/popover_layer.tsx";
import {close_popover} from "../../src/popovers/popover_state.ts";
import {MAX_ROWS_IN_POPOVER, group_popover_rows} from "../../src/popovers/user_group_popover.tsx";
import {RenderedContent} from "../../src/rendered_markdown/rendered_content.tsx";
import {use_app} from "../../src/state/app_context.ts";
import type {AppState} from "../../src/state/types.ts";
import {
    make_app_state,
    make_channel_message,
    make_user,
    make_user_group,
} from "../fixtures/app_state.ts";
import {stub_popover_api} from "../fixtures/popover.ts";
import type {RenderedApp} from "../fixtures/render_with_app.tsx";
import {render_with_app} from "../fixtures/render_with_app.tsx";

let rendered: RenderedApp | undefined;

beforeEach(() => {
    stub_popover_api();
});

afterEach(() => {
    close_popover();
    rendered?.dispose();
    rendered = undefined;
    document.body.replaceChildren();
});

// Group 5, "support", holds King Hamlet, Iago, a bot, a deactivated
// user, and the subgroup "role:moderators".
function make_state(): AppState {
    const state = make_app_state({
        user_groups: {
            5: make_user_group({
                id: 5,
                name: "support",
                description: "Answers questions",
                members: [11, 8, 30, 31],
                direct_subgroup_ids: [6],
            }),
            6: make_user_group({
                id: 6,
                name: "role:moderators",
                is_system_group: true,
                members: [12],
            }),
            7: make_user_group({id: 7, name: "empty", deactivated: true}),
        },
    });
    state.users[30] = make_user({user_id: 30, full_name: "Welcome Bot", is_bot: true});
    state.users[31] = make_user({user_id: 31, full_name: "Gone", is_active: false});
    return state;
}

function mount(content: string, state = make_state()): RenderedApp {
    state.messages = {1: make_channel_message({id: 1, content})};
    function Content(): ReturnType<typeof RenderedContent> {
        const app = use_app();
        return <RenderedContent message={app.state.messages[1]!} />;
    }
    const app = render_with_app(
        () => (
            <>
                <Content />
                <PopoverLayer />
            </>
        ),
        {state},
    );
    rendered = app;
    return app;
}

function open(app: RenderedApp): HTMLElement | null {
    app.container.querySelector<HTMLElement>(".user-group-mention")!.click();
    flush();
    return app.container.querySelector<HTMLElement>(".user-group-popover");
}

describe("user group popover", () => {
    it("shows the group, its member count and its members", () => {
        const app = mount(
            '<p><span class="user-group-mention" data-user-group-id="5">@support</span></p>',
        );
        const popover = open(app)!;
        expect(popover.getAttribute("aria-label")).toBe("support");
        expect(popover.querySelector(".user-group-popover-description")?.textContent).toBe(
            "Answers questions",
        );
        expect(popover.querySelector(".user-group-popover-count")?.textContent).toBe("5 members");
        expect(
            [...popover.querySelectorAll(".user-group-popover-member")].map(
                (row) => row.textContent,
            ),
        ).toEqual(["Moderators", "Iago", "King Hamlet", "Welcome Bot"]);
        // A second click closes it.
        app.container.querySelector<HTMLElement>(".user-group-mention")!.click();
        flush();
        expect(app.container.querySelector(".user-group-popover")).toBeNull();
        // The popover follows events.
        const reopened = open(app)!;
        app.update((state) => {
            state.user_groups[5]!.name = "helpers";
            state.user_groups[5]!.members = [8];
        });
        expect(reopened.getAttribute("aria-label")).toBe("helpers");
        expect(reopened.querySelector(".user-group-popover-count")?.textContent).toBe("2 members");
    });

    it("says when a group has no members or is deactivated", () => {
        const app = mount(
            '<p><span class="user-group-mention silent" data-user-group-id="7">empty</span></p>',
        );
        const popover = open(app)!;
        expect(popover.querySelector(".user-group-popover-count")).toBeNull();
        expect(popover.querySelector(".user-card-deactivated")?.textContent).toBe(
            "This group has been deactivated.",
        );
        expect(popover.querySelector(".user-group-popover-empty")?.textContent).toBe(
            "This group has no members.",
        );
    });

    it("opens nothing for a group the client does not know", () => {
        const app = mount(
            '<p><span class="user-group-mention" data-user-group-id="404">@old</span></p>',
        );
        expect(open(app)).toBeNull();
    });

    it("lists at most 30 rows", () => {
        const state = make_state();
        const member_ids = Array.from({length: 40}, (_, index) => 100 + index);
        for (const user_id of member_ids) {
            state.users[user_id] = make_user({user_id, full_name: `User ${user_id}`});
        }
        state.user_groups[5]!.members = member_ids;
        const rows = group_popover_rows(state.user_groups[5]!, state);
        expect(rows.subgroups).toHaveLength(1);
        expect(rows.members).toHaveLength(MAX_ROWS_IN_POPOVER - 1);
        expect(rows.hidden_count).toBe(11);
        expect(rows.members_count).toBe(41);
    });
});
