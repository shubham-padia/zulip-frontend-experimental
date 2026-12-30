import {flush} from "solid-js";
import {afterEach, beforeEach, describe, expect, it} from "vitest";

import {compose_controller} from "../../src/compose/compose_state.ts";
import type {ComposeRequest} from "../../src/compose/compose_state.ts";
import {PopoverLayer} from "../../src/popovers/popover_layer.tsx";
import {close_popover, open_popover} from "../../src/popovers/popover_state.ts";
import {
    group_card_members,
    group_message_recipient_ids,
} from "../../src/popovers/user_group_popover.tsx";
import {RenderedContent} from "../../src/rendered_markdown/rendered_content.tsx";
import {use_app} from "../../src/state/app_context.ts";
import type {AppState} from "../../src/state/types.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_system_group, make_user_group} from "../fixtures/example_group.ts";
import {make_channel_message} from "../fixtures/example_message.ts";
import {make_user} from "../fixtures/example_user.ts";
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

// Group 5, "support", holds the current user Iago, King Hamlet, a bot, a deactivated
// user, and the subgroup "role:moderators".
function make_state(): AppState {
    const state = make_app_state({
        user_groups: {
            ...make_system_group("everyone", {members: [8, 11, 12]}),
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

function count_text(popover: HTMLElement): string | undefined {
    return popover.querySelector(".user-group-popover-count")?.textContent;
}

function names(popover: HTMLElement): string | undefined {
    return popover.querySelector(".user-group-popover-names")?.textContent;
}

function action_labels(popover: HTMLElement): string[] {
    return [...popover.querySelectorAll(":scope .user-group-popover-actions [role=menuitem]")].map(
        (item) => item.textContent,
    );
}

const support_mention =
    '<p><span class="user-group-mention" data-user-group-id="5">@support</span></p>';

describe("user group popover", () => {
    it("shows the group, its member count and its members", () => {
        const app = mount(support_mention);
        const popover = open(app)!;
        expect(popover.getAttribute("aria-label")).toBe("support");
        expect(popover.querySelector(".user-group-popover-description")?.textContent).toBe(
            "Answers questions",
        );
        expect(count_text(popover)).toBe("4 members, including you");
        expect(names(popover)).toBe("King, Othello, Welcome, and you");
        expect(
            [...popover.querySelectorAll<HTMLElement>(".user-group-popover-picture")].map(
                (picture) => picture.dataset["tooltip"],
            ),
        ).toEqual(["King Hamlet", "Othello, the Moor of Venice", "Welcome Bot", "Iago"]);
        // A bot has no presence.
        expect(popover.querySelectorAll(".presence-dot")).toHaveLength(3);
        expect(popover.querySelector(".user-group-popover-subgroups")?.textContent).toBe(
            "Groups in it: Moderators",
        );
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
        expect(count_text(reopened)).toBe("2 members");
    });

    it("says when a group has no members or is deactivated", () => {
        const app = mount(
            '<p><span class="user-group-mention silent" data-user-group-id="7">empty</span></p>',
        );
        const popover = open(app)!;
        expect(count_text(popover)).toBe("This group has no members.");
        expect(popover.querySelector(".user-group-popover-pictures")).toBeNull();
        expect(popover.querySelector(".user-group-popover-actions")).toBeNull();
        expect(popover.querySelector(".user-group-popover-deactivated")?.textContent).toBe(
            "This group has been deactivated.",
        );
    });

    it("opens nothing for a group the client does not know", () => {
        const app = mount(
            '<p><span class="user-group-mention" data-user-group-id="404">@old</span></p>',
        );
        expect(open(app)).toBeNull();
        expect(open_popover()).toBeUndefined();
        // Its mention keeps the name the server gave it.
        expect(app.container.querySelector(".user-group-mention")?.textContent).toBe("@old");
    });

    it("closes when its group is deleted", () => {
        const app = mount(support_mention);
        expect(open(app)).not.toBeNull();
        app.update((state) => {
            Reflect.deleteProperty(state.user_groups, 5);
        });
        flush();
        expect(open_popover()).toBeUndefined();
        expect(app.container.querySelector(".user-group-popover")).toBeNull();
        expect(app.container.querySelector(".user-group-mention")?.textContent).toBe("@support");
    });

    it("hides members of a larger group behind their number", () => {
        const state = make_state();
        const member_ids = Array.from({length: 40}, (_, index) => 100 + index);
        for (const user_id of member_ids) {
            state.users[user_id] = make_user({user_id, full_name: `User ${user_id}`});
        }
        state.user_groups[5]!.name = "support team";
        state.user_groups[5]!.members = member_ids;
        const members = group_card_members(state.user_groups[5]!, state);
        expect(members.shown).toHaveLength(5);
        expect(members.hidden_count).toBe(36);

        const popover = open(mount(support_mention, state))!;
        expect(count_text(popover)).toBe("41 members");
        // People with the same first name keep their whole names.
        expect(names(popover)).toBe("Othello, User 100, User 101, User 102, User 103, and 36 more");
        const link = popover.querySelector(".user-group-popover-hidden-count")!;
        expect(link.textContent).toBe("+36");
        expect(link.getAttribute("aria-label")).toBe("View all members");
        expect(link.getAttribute("href")).toBe("#groups/5/support.20team/members");
        expect(popover.querySelector(".user-group-popover-settings")?.getAttribute("href")).toBe(
            "#groups/5/support.20team/general",
        );
    });

    it("links the hidden members of a role to the organization's users", () => {
        const state = make_state();
        state.user_groups[6]!.members = Array.from({length: 40}, (_, index) => 100 + index);
        const popover = open(
            mount(
                '<p><span class="user-group-mention" data-user-group-id="6">@Moderators</span></p>',
                state,
            ),
        )!;
        const link = popover.querySelector(".user-group-popover-hidden-count")!;
        expect(link.getAttribute("aria-label")).toBe("View all users");
        expect(link.getAttribute("href")).toBe("#organization/users");
    });

    it("counts members that a guest does not see", () => {
        const state = make_state();
        Reflect.deleteProperty(state.users, 12);
        const popover = open(mount(support_mention, state))!;
        expect(count_text(popover)).toBe("4 members, including you");
        expect(names(popover)).toBe("King, Welcome, you, and 1 more");
        // They could not see whom they write to.
        expect(action_labels(popover)).toEqual([]);
    });

    it("messages everyone else in the group", () => {
        const app = mount(support_mention);
        const popover = open(app)!;
        const requests: ComposeRequest[] = [];
        compose_controller(app.state).handle_requests((request) => {
            requests.push(request);
        });
        expect(action_labels(popover)).toEqual(["Message all"]);
        popover.querySelector<HTMLElement>("[role=menuitem]")!.click();
        flush();
        expect(requests).toEqual([
            {
                kind: "start",
                options: {message_type: "dm", trigger: "user_card", user_ids: [8, 30, 12]},
            },
        ]);
        expect(open_popover()).toBeUndefined();
    });

    it("messages only small groups with somebody else in them", () => {
        const state = make_state();
        const group = state.user_groups[5]!;
        const recipients = (): number[] | undefined => group_message_recipient_ids(group, state);
        group.direct_subgroup_ids = [];
        group.members = [state.current_user_id];
        expect(recipients()).toBeUndefined();
        group.members = [8];
        expect(recipients()).toEqual([8]);
        group.deactivated = true;
        expect(recipients()).toBeUndefined();
        group.deactivated = false;
        group.members = Array.from({length: 21}, (_, index) => 100 + index);
        for (const user_id of group.members) {
            state.users[user_id] = make_user({user_id, full_name: `User ${user_id}`});
        }
        expect(recipients()).toBeUndefined();
        group.members = group.members.slice(1);
        expect(recipients()).toHaveLength(20);
        // Nobody may authorize direct messages.
        state.realm.realm_direct_message_permission_group = {
            direct_members: [],
            direct_subgroups: [],
        };
        expect(recipients()).toBeUndefined();
    });

    it("mentions the group in a reply to the message it opened from", () => {
        const state = make_state();
        state.user_groups[5]!.can_mention_group = {
            direct_members: [state.current_user_id],
            direct_subgroups: [],
        };
        const app = mount(support_mention, state);
        const requests: ComposeRequest[] = [];
        compose_controller(app.state).handle_requests((request) => {
            requests.push(request);
        });
        // A pill is in no message.
        const pill_card = open(app)!;
        expect(action_labels(pill_card)).toEqual(["Message all", "Copy mention"]);
        close_popover();
        flush();

        const mention = app.container.querySelector<HTMLElement>(".user-group-mention")!;
        mention.parentElement!.dataset["messageId"] = "1";
        const popover = open(app)!;
        expect(action_labels(popover)).toEqual(["Message all", "Mention here"]);
        popover.querySelectorAll<HTMLElement>("[role=menuitem]")[1]!.click();
        flush();
        expect(requests).toContainEqual({kind: "insert_inline", text: "@*support*"});
    });

    it("has no settings link for a guest", () => {
        const state = make_state();
        state.users[11]!.is_guest = true;
        const app = mount(
            '<p><span class="user-group-mention" data-user-group-id="5">@support</span></p>',
            state,
        );
        expect(open(app)!.querySelector(".user-group-popover-settings")).toBeNull();
    });

    it("stays open from a mention drawn again, and closes on a click on it", () => {
        const app = mount(support_mention);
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
});
