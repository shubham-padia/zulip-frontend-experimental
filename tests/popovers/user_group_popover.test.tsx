import {flush} from "solid-js";
import {afterEach, beforeEach, describe, expect, it} from "vitest";

import {PopoverLayer} from "../../src/popovers/popover_layer.tsx";
import {close_popover, open_popover} from "../../src/popovers/popover_state.ts";
import {
    MAX_ROWS_IN_POPOVER,
    group_edit_hash,
    group_popover_rows,
} from "../../src/popovers/user_group_popover.tsx";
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

    it("links a cut list to the group's members, and every list to its settings", () => {
        const state = make_state();
        const member_ids = Array.from({length: 40}, (_, index) => 100 + index);
        for (const user_id of member_ids) {
            state.users[user_id] = make_user({user_id, full_name: `User ${user_id}`});
        }
        state.user_groups[5]!.name = "support team";
        state.user_groups[5]!.members = member_ids;
        const app = mount(
            '<p><span class="user-group-mention" data-user-group-id="5">@support</span></p>',
            state,
        );
        const popover = open(app)!;
        const view_all = popover.querySelector<HTMLAnchorElement>(".user-group-popover-link")!;
        expect(view_all.textContent).toBe("View all members");
        expect(view_all.getAttribute("href")).toBe("#groups/5/support.20team/members");
        const settings = popover.querySelector(".user-group-popover-actions a")!;
        expect(settings.textContent).toBe("Group settings");
        expect(settings.getAttribute("href")).toBe("#groups/5/support.20team/general");
    });

    it("lists all of a short list, without a link to the members", () => {
        const app = mount(
            '<p><span class="user-group-mention" data-user-group-id="5">@support</span></p>',
        );
        const popover = open(app)!;
        expect(popover.querySelector(".user-group-popover-view-all")).toBeNull();
        expect(popover.querySelector(".user-group-popover-actions")).not.toBeNull();
    });

    it("links a cut system group to the organization's users and bots", () => {
        const state = make_state();
        const member_ids = Array.from({length: 40}, (_, index) => 100 + index);
        for (const user_id of member_ids) {
            state.users[user_id] = make_user({user_id, full_name: `User ${user_id}`});
        }
        state.user_groups[6]!.members = member_ids;
        const app = mount(
            '<p><span class="user-group-mention" data-user-group-id="6">@Moderators</span></p>',
            state,
        );
        const popover = open(app)!;
        const link = popover.querySelector<HTMLAnchorElement>(".user-group-popover-link")!;
        expect(link.textContent).toBe("View all users");
        expect(link.getAttribute("href")).toBe("#organization/users");

        // With a bot among them, the row names users and bots.
        app.update((draft) => {
            draft.user_groups[6]!.members = [...member_ids, 30];
        });
        const row = popover.querySelector(".user-group-popover-view-all")!;
        expect(row.textContent).toBe("View all users and bots");
        expect(
            [...row.querySelectorAll("a")].map((a) => [a.textContent, a.getAttribute("href")]),
        ).toEqual([
            ["users", "#organization/users"],
            ["bots", "#organization/bots"],
        ]);
    });

    it("has no settings link for a guest", () => {
        const state = make_state();
        state.users[11]!.is_guest = true;
        const app = mount(
            '<p><span class="user-group-mention" data-user-group-id="5">@support</span></p>',
            state,
        );
        expect(open(app)!.querySelector(".user-group-popover-actions")).toBeNull();
    });

    it("opens a member's card, or a subgroup's popover, from its row", () => {
        const app = mount(
            '<p><span class="user-group-mention" data-user-group-id="5">@support</span></p>',
        );
        const mention = app.container.querySelector<HTMLElement>(".user-group-mention")!;
        const row = (popover: Element, name: string): HTMLButtonElement =>
            [
                ...popover.querySelectorAll<HTMLButtonElement>(".user-group-popover-member-button"),
            ].find((button) => button.textContent === name)!;

        row(open(app)!, "Moderators").click();
        flush();
        const subgroup = app.container.querySelector<HTMLElement>(".user-group-popover")!;
        expect(subgroup.getAttribute("aria-label")).toBe("Moderators");
        expect(open_popover()?.anchor).toBe(mention);

        // A second click on the mention closes the subgroup's popover.
        mention.click();
        flush();
        expect(open_popover()).toBeUndefined();

        row(open(app)!, "Iago").click();
        flush();
        expect(app.container.querySelector(".user-group-popover")).toBeNull();
        expect(open_popover()).toMatchObject({kind: "user_card", user_id: 11, anchor: mention});
        expect(app.container.querySelector("[role=dialog][aria-label=Iago]")).not.toBeNull();
    });

    it("stays open from a mention drawn again, and closes on a click on it", () => {
        const app = mount(
            '<p><span class="user-group-mention" data-user-group-id="5">@support</span></p>',
        );
        const popover = open(app)!;
        app.update((state) => {
            state.user_groups[5]!.name = "helpers";
        });
        const mention = app.container.querySelector<HTMLElement>(".user-group-mention")!;
        expect(mention.textContent).toBe("@helpers");
        expect(popover.isConnected).toBe(true);
        expect(open_popover()?.anchor).toBe(mention);

        // A press on the new mention is the mention's, not one
        // outside the popover, and its click closes the popover.
        mention.dispatchEvent(new PointerEvent("pointerdown", {bubbles: true}));
        mention.click();
        flush();
        expect(open_popover()).toBeUndefined();
        expect(app.container.querySelector(".user-group-popover")).toBeNull();
    });

    it("builds a group's hash as the web app's group_edit_url", () => {
        expect(group_edit_hash({id: 24, name: "role:moderators"}, "general")).toBe(
            "#groups/24/role.3Amoderators/general",
        );
    });
});
