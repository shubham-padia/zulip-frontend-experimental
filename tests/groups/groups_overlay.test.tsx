import {flush} from "solid-js";
import {afterEach, beforeEach, describe, expect, it} from "vitest";

import {ApiError} from "../../src/api/client.ts";
import {remember_group_settings_tab} from "../../src/groups/group_settings.tsx";
import {GroupsOverlay} from "../../src/groups/groups_overlay.tsx";
import type {AppActions, AppState, UserGroup} from "../../src/state/types.ts";
import {find_by_name} from "../fixtures/accessible_name.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {press_esc_in_dialog, stub_dialog_api} from "../fixtures/dialog.ts";
import {make_channel, make_channel_info} from "../fixtures/example_channel.ts";
import {make_user_group} from "../fixtures/example_group.ts";
import {make_user} from "../fixtures/example_user.ts";
import {
    finder_field,
    finder_notes,
    finder_rows,
    press_in_finder,
    type_in_finder,
} from "../fixtures/member_finder.ts";
import {
    can_change_rule,
    choose_holder,
    chooser_options,
    open_chooser,
    permission_rule,
    rule_names,
    rule_text,
    type_in_chooser,
} from "../fixtures/permission_rule.ts";
import {stub_popover_api} from "../fixtures/popover.ts";
import type {RenderedApp} from "../fixtures/render_with_app.tsx";
import {render_with_app} from "../fixtures/render_with_app.tsx";
import {requests_of, stub_fetch_sequence, success} from "../fixtures/server_payloads.ts";

let rendered: RenderedApp | undefined;

beforeEach(() => {
    stub_dialog_api();
    stub_popover_api();
});

afterEach(async () => {
    rendered?.dispose();
    rendered = undefined;
    window.location.hash = "";
    await next_task();
});

async function next_task(): Promise<void> {
    await new Promise((resolve) => {
        setTimeout(resolve, 0);
    });
}

async function go_to(hash: string): Promise<void> {
    window.location.hash = hash;
    await next_task();
    flush();
}

// Iago (11) is an administrator; role groups are 9 to 16, as on the
// development server.
function groups_state(fields: Partial<AppState> = {}): AppState {
    const role = (
        id: number,
        name: string,
        members: number[] = [],
        subgroups: number[] = [],
    ): UserGroup =>
        make_user_group({
            id,
            name,
            members,
            direct_subgroup_ids: subgroups,
            is_system_group: true,
        });
    return make_app_state({
        user_groups: {
            9: role(9, "role:nobody"),
            10: role(10, "role:owners", [8]),
            11: role(11, "role:administrators", [11], [10]),
            12: role(12, "role:moderators", [], [11]),
            13: role(13, "role:fullmembers", [12], [12]),
            14: role(14, "role:members", [], [13]),
            15: role(15, "role:everyone", [], [14]),
            16: role(16, "role:internet", [], [15]),
            24: make_user_group({
                id: 24,
                name: "hamletcharacters",
                description: "Characters of Hamlet",
                members: [8, 12],
                creator_id: 8,
                date_created: 1_796_053_969,
                can_manage_group: {direct_members: [8], direct_subgroups: []},
                can_mention_group: 15,
                can_leave_group: 15,
            }),
            25: make_user_group({
                id: 25,
                name: "leadership",
                description: "",
                members: [11],
                can_join_group: 14,
                can_leave_group: 15,
            }),
            26: make_user_group({id: 26, name: "retired", deactivated: true}),
        },
        ...fields,
    });
}

// As on the development server, but with administrators managing
// every group.
function admin_state(): AppState {
    const state = groups_state();
    state.realm.realm_can_manage_all_groups = 11;
    return state;
}

async function render_overlay(
    hash: string,
    options: {state?: AppState; actions?: Partial<AppActions>} = {},
): Promise<RenderedApp> {
    window.location.hash = "#inbox";
    await next_task();
    rendered = render_with_app(() => <GroupsOverlay />, {
        state: options.state ?? groups_state(),
        ...(options.actions !== undefined && {actions: options.actions}),
    });
    await go_to(hash);
    return rendered;
}

function rows(container: HTMLElement): string[] {
    return [
        ...container.querySelectorAll(":scope .groups-overlay-row .groups-overlay-row-title"),
    ].map((name) => name.textContent);
}

function row(container: HTMLElement, group_id: number): HTMLElement {
    return container.querySelector(
        `.groups-overlay-row[data-group-id="${CSS.escape(String(group_id))}"]`,
    )!;
}

function save_button(container: HTMLElement): HTMLButtonElement | undefined {
    return [...container.querySelectorAll("button")].find(
        (button) => button.textContent === "Save changes",
    );
}

async function submit_dialog(container: HTMLElement): Promise<void> {
    container
        .querySelector<HTMLButtonElement>(":scope .settings-dialog button[type='submit']")!
        .click();
    await next_task();
    flush();
}

function type(input: HTMLInputElement, text: string): void {
    input.value = text;
    input.dispatchEvent(new InputEvent("input", {bubbles: true}));
    flush();
}

function choose_suggestion(input: HTMLInputElement, text: string): void {
    type(input, text);
    input.dispatchEvent(new KeyboardEvent("keydown", {key: "Enter", bubbles: true}));
    flush();
}

describe("GroupsOverlay", () => {
    it("opens at its URLs and goes back to the view behind it", async () => {
        const {container} = await render_overlay("#feed");
        expect(container.querySelector(".groups-overlay")).toBeNull();

        await go_to("#groups/your");
        expect(container.querySelector<HTMLDialogElement>("dialog")!.open).toBe(true);
        expect(container.querySelector(".channels-overlay-title")?.textContent).toBe("User groups");
        expect(rows(container)).toEqual(["leadership"]);

        container.querySelector<HTMLButtonElement>(".channels-overlay-close:not(a)")!.click();
        await next_task();
        flush();
        expect(window.location.hash).toBe("#feed");
        expect(container.querySelector(".groups-overlay")).toBeNull();
    });

    it("lists all groups, roles, and filters them", async () => {
        const {container, update} = await render_overlay("#groups/all");
        // Deactivated groups show only with the filter.
        expect(rows(container)).toEqual(["hamletcharacters", "leadership"]);
        const visibility = container.querySelector<HTMLSelectElement>(
            ".groups-overlay-visibility",
        )!;
        visibility.value = "deactivated";
        visibility.dispatchEvent(new Event("change", {bubbles: true}));
        flush();
        expect(rows(container)).toEqual(["retiredDeactivated"]);
        visibility.value = "all";
        visibility.dispatchEvent(new Event("change", {bubbles: true}));
        flush();
        const filter = container.querySelector<HTMLInputElement>(".settings-filter-input")!;
        type(filter, "hamlet");
        expect(rows(container)).toEqual(["hamletcharacters"]);
        type(filter, "");

        await go_to("#groups/roles");
        expect(rows(container)).toEqual([
            "Everyone including guests",
            "Everyone except guests",
            "Moderators",
            "Administrators",
            "Owners",
        ]);
        // Every member is a full member until the organization has a
        // waiting period.
        update((draft) => {
            draft.realm.realm_waiting_period_threshold = 3;
        });
        expect(rows(container)).toContain("Full members");
    });

    it("joins and leaves groups from the list, live from events", async () => {
        const {container, actions, update} = await render_overlay("#groups/all", {
            state: admin_state(),
        });
        const join_button = (): HTMLButtonElement | null =>
            row(container, 24).querySelector<HTMLButtonElement>(".groups-overlay-join");
        const join = join_button()!;
        expect(join.disabled).toBe(false);
        expect(join.textContent).toBe("Join group");
        join.click();
        await next_task();
        expect(actions.calls).toEqual([
            ["update_user_group_membership", 24, "members", {add: [11], delete: []}],
        ]);
        update((draft) => {
            draft.user_groups[24]!.members.push(11);
        });
        // Joining a group opens it, with the button beside its name.
        expect(window.location.hash).toBe("#groups/24/hamletcharacters/general");
        await next_task();
        expect(join_button()).toBeNull();
        expect(document.activeElement).toBe(row(container, 24).querySelector("a"));
        await go_to("#groups/all");
        expect(join_button()!.textContent).toBe("Leave group");
        expect(join_button()!.dataset["tooltip"]).toBe("Leave group hamletcharacters");
    });

    it("shows a group's settings and members", async () => {
        const {container, actions, update} = await render_overlay(
            "#groups/24/hamletcharacters/general",
            {state: admin_state()},
        );
        expect(row(container, 24).classList.contains("is-highlighted")).toBe(true);
        expect(container.querySelector(".group-settings-name-text")?.textContent).toBe(
            "hamletcharacters",
        );
        expect(container.querySelector(".group-settings-description")?.textContent).toBe(
            "Characters of Hamlet",
        );
        expect(container.querySelector(".channel-settings-creation")?.textContent).toMatch(
            /^Created by King Hamlet on .*\. Group ID: 24\.$/,
        );
        expect(rule_text(permission_rule(container, "Who can administer this group"))).toBe(
            "King Hamlet can administer this group. / 1 person / Also those who can administer all groups",
        );

        await go_to("#groups/24/hamletcharacters/members");
        expect(container.querySelector(".group-membership-status")?.textContent).toBe(
            "You are not a member of this group.",
        );
        expect(finder_rows(container, "Members")).toEqual([
            "King Hamlet | (hidden) | Can manage | Remove",
            "Othello, the Moor of Venice | (hidden) | Remove",
        ]);

        type_in_finder(container, "iago");
        await press_in_finder(container, "Enter");
        type_in_finder(container, "leader");
        await press_in_finder(container, "Enter");
        expect(actions.calls).toEqual([
            ["update_user_group_membership", 24, "members", {add: [11], delete: []}],
            ["update_user_group_membership", 24, "subgroups", {add: [25], delete: []}],
        ]);

        update((draft) => {
            draft.user_groups[24]!.direct_subgroup_ids.push(25);
        });
        expect(container.querySelector(".group-membership-status")?.textContent).toBe(
            "You are a member of this group because you are a member of a subgroup (leadership).",
        );
        expect(finder_rows(container, "Added just now")).toEqual(["leadership | 1 person | Undo"]);
        find_by_name(container, "Undo leadership").click();
        await next_task();
        expect(actions.calls.at(-1)).toEqual([
            "update_user_group_membership",
            24,
            "subgroups",
            {add: [], delete: [25]},
        ]);

        type_in_finder(container, "");
        find_by_name(container, "Remove Othello, the Moor of Venice").click();
        await next_task();
        expect(actions.calls.at(-1)).toEqual([
            "update_user_group_membership",
            24,
            "members",
            {add: [], delete: [12]},
        ]);
        update((draft) => {
            draft.user_groups[24]!.members = [8];
        });
        expect(finder_rows(container, "Members")).toContain(
            "Othello, the Moor of Venice | Removed | Undo",
        );
        find_by_name(container, "Undo Othello, the Moor of Venice").click();
        await next_task();
        expect(actions.calls.at(-1)).toEqual([
            "update_user_group_membership",
            24,
            "members",
            {add: [12], delete: []},
        ]);
    });

    it("closes on Esc, back to the view behind it", async () => {
        const {container} = await render_overlay("#groups/24/hamletcharacters/general");
        press_esc_in_dialog(container.querySelector("dialog")!);
        await next_task();
        flush();
        expect(window.location.hash).toBe("#inbox");
        expect(container.querySelector("dialog")).toBeNull();
    });

    it("closes on a click outside the panel", async () => {
        const {container} = await render_overlay("#groups/24/hamletcharacters/general");
        container.querySelector("dialog")!.click();
        await next_task();
        flush();
        expect(window.location.hash).toBe("#inbox");
        expect(container.querySelector("dialog")).toBeNull();
    });

    it("focuses the row of a group opened by its link", async () => {
        const {container} = await render_overlay("#groups/24/hamletcharacters/general");
        expect(document.activeElement).toBe(
            row(container, 24).querySelector(".channels-overlay-row-link"),
        );
    });

    it("saves changed group permissions together", async () => {
        const {container, actions} = await render_overlay("#groups/24/hamletcharacters/general", {
            state: admin_state(),
        });
        expect(save_button(container)).toBeUndefined();
        const mention = permission_rule(container, "Who can mention this group");
        expect(rule_text(mention)).toBe(
            "Everyone including guests can mention this group. / 3 people",
        );
        choose_holder(mention, "Moderators");
        expect(rule_names(mention)).toEqual(["Moderators"]);
        choose_holder(
            permission_rule(container, "Who can leave this group"),
            "Only those who can remove members from this group",
        );
        const save = save_button(container)!;
        save.click();
        await next_task();
        expect(actions.calls).toEqual([
            [
                "update_user_group",
                24,
                {
                    permissions: [
                        {setting: "can_mention_group", new_value: 12, old_value: 15},
                        {setting: "can_leave_group", new_value: 9, old_value: 15},
                    ],
                },
            ],
        ]);
    });

    it("suggests the group's members first for its permissions", async () => {
        const state = admin_state();
        // Of these two, only Imogen is a member.
        state.users[11]!.full_name = "Iago";
        state.users[12]!.full_name = "Imogen";
        const {container} = await render_overlay("#groups/24/hamletcharacters/general", {state});
        const mention = permission_rule(container, "Who can mention this group");
        open_chooser(mention);
        type_in_chooser(mention, "i");
        expect(chooser_options(mention).slice(0, 2)).toEqual(["Imogen", "Iago"]);
    });

    it("drops unsaved permissions once someone else changes them", async () => {
        const {container, update} = await render_overlay("#groups/24/hamletcharacters/general", {
            state: admin_state(),
        });
        choose_holder(
            permission_rule(container, "Who can leave this group"),
            "Only those who can remove members from this group",
        );
        expect(save_button(container)).toBeDefined();
        update((draft) => {
            draft.user_groups[24]!.can_leave_group = 12;
        });
        expect(save_button(container)).toBeUndefined();
    });

    it("tells why the user may not join or leave", async () => {
        const state = groups_state();
        state.user_groups[24]!.can_join_group = 9;
        state.user_groups[24]!.can_leave_group = 9;
        state.user_groups[24]!.can_manage_group = 9;
        state.user_groups[24]!.can_add_members_group = 9;
        state.user_groups[24]!.can_remove_members_group = 9;
        const {container} = await render_overlay("#groups/24/hamletcharacters/general", {state});
        const button = container.querySelector<HTMLButtonElement>(".group-settings-join")!;
        expect(button.disabled).toBe(true);
        expect(button.parentElement?.dataset["tooltip"]).toMatch(
            /^You do not have permission to (join|leave) this group\.$/,
        );
    });

    it("says who has a permission the user may not change", async () => {
        const state = groups_state();
        state.user_groups[24]!.can_join_group = {direct_members: [], direct_subgroups: []};
        const {container} = await render_overlay("#groups/24/hamletcharacters/general", {state});
        const rules = [...container.querySelectorAll<HTMLElement>(".permission-rule")];
        expect(rules).toHaveLength(6);
        expect(rule_text(rules[1]!)).toBe(
            "Everyone including guests can mention this group. / 3 people",
        );
        expect(rule_text(rules[4]!)).toBe(
            "Only those who can add members to this group can join this group.",
        );
        expect(rules.some((rule) => can_change_rule(rule))).toBe(false);
        expect(new Set(rules.map((rule) => rule.dataset["tooltip"]))).toEqual(
            new Set(["You do not have permission to edit this setting."]),
        );
    });

    it("renames, deactivates and reactivates a group", async () => {
        const {container, actions, update} = await render_overlay(
            "#groups/24/hamletcharacters/general",
            {state: admin_state()},
        );
        container.querySelector<HTMLButtonElement>(".group-settings-edit")!.click();
        flush();
        expect(document.activeElement).toBe(container.querySelector(":scope dialog textarea"));
        type(
            container.querySelector<HTMLInputElement>(":scope .settings-dialog input")!,
            "Hamlet's people",
        );
        await submit_dialog(container);
        expect(actions.calls).toEqual([["update_user_group", 24, {name: "Hamlet's people"}]]);
        expect(container.querySelector(".settings-dialog")).toBeNull();

        container.querySelector<HTMLButtonElement>(".group-settings-deactivate")!.click();
        flush();
        expect(container.querySelector(":scope .settings-dialog .dialog-title")?.textContent).toBe(
            "Deactivate hamletcharacters?",
        );
        await submit_dialog(container);
        expect(actions.calls.at(-1)).toEqual(["deactivate_user_group", 24]);
        update((draft) => {
            draft.user_groups[24]!.deactivated = true;
        });
        expect(container.querySelector(".settings-banner")?.textContent).toContain(
            "This group is deactivated.",
        );
        container.querySelector<HTMLButtonElement>(".group-settings-reactivate")!.click();
        await next_task();
        expect(actions.calls.at(-1)).toEqual(["update_user_group", 24, {deactivated: false}]);
    });

    it("shows the server's error", async () => {
        const {container} = await render_overlay("#groups/24/hamletcharacters/general", {
            state: admin_state(),
            actions: {
                async deactivate_user_group() {
                    await Promise.resolve();
                    throw new ApiError({
                        msg: "Cannot deactivate user group in use.",
                        code: "CANNOT_DEACTIVATE_GROUP_IN_USE",
                        http_status: 400,
                    });
                },
            },
        });
        container.querySelector<HTMLButtonElement>(".group-settings-deactivate")!.click();
        flush();
        await submit_dialog(container);
        expect(container.querySelector("[role='alert']")?.textContent).toBe(
            "Cannot deactivate user group in use.",
        );
    });

    it("shows why a group could not be reactivated", async () => {
        const state = admin_state();
        state.user_groups[24]!.deactivated = true;
        const {container} = await render_overlay("#groups/24/hamletcharacters/general", {
            state,
            actions: {
                async update_user_group() {
                    await Promise.resolve();
                    throw new ApiError({
                        msg: "Insufficient permission",
                        code: "BAD_REQUEST",
                        http_status: 400,
                    });
                },
            },
        });
        container.querySelector<HTMLButtonElement>(".group-settings-reactivate")!.click();
        await next_task();
        flush();
        expect(container.querySelector("[role='alert']")?.textContent).toBe(
            "Insufficient permission",
        );
    });

    it("says what keeps a group from being deactivated", async () => {
        let objections: unknown[] = [{type: "subgroup", supergroup_ids: [24, 15]}];
        const {container} = await render_overlay("#groups/25/leadership/general", {
            state: admin_state(),
            actions: {
                async deactivate_user_group() {
                    await Promise.resolve();
                    throw new ApiError({
                        msg: "Cannot deactivate user group in use.",
                        code: "CANNOT_DEACTIVATE_GROUP_IN_USE",
                        http_status: 400,
                        body: {objections},
                    });
                },
            },
        });
        const deactivate = async (): Promise<void> => {
            container.querySelector<HTMLButtonElement>(".group-settings-deactivate")!.click();
            flush();
            await submit_dialog(container);
        };
        const links = (): (string | null)[] =>
            [...container.querySelectorAll(":scope .group-settings-in-use a")].map((link) =>
                link.getAttribute("href"),
            );
        await deactivate();
        expect(container.querySelector(".group-settings-in-use")?.textContent).toBe(
            "To deactivate this group, you must first remove it from all other groups. This group is currently a subgroup of: hamletcharacters, Everyone including guests.",
        );
        expect(links()).toEqual([
            "#groups/24/hamletcharacters/members",
            "#groups/15/role.3Aeveryone/members",
        ]);

        container.querySelector<HTMLButtonElement>(".dialog-cancel")!.click();
        flush();

        // A permission has to go first, even for a subgroup.
        objections = [{type: "realm", settings: ["can_create_groups"]}, ...objections];
        await deactivate();
        expect(container.querySelector(".group-settings-in-use")?.textContent).toBe(
            "To deactivate this group, you must first remove all permissions assigned to it.View permissions",
        );
        expect(links()).toEqual(["#groups/25/leadership/permissions"]);

        container.querySelector<HTMLAnchorElement>(":scope .group-settings-in-use a")!.click();
        flush();
        expect(container.querySelector(".settings-dialog")).toBeNull();
    });

    it("asks before joining a group the user is in through a subgroup", async () => {
        const state = admin_state();
        state.user_groups[24]!.direct_subgroup_ids = [25];
        const {container, actions} = await render_overlay("#groups/24/hamletcharacters/general", {
            state,
        });
        container.querySelector<HTMLButtonElement>(".group-settings-join")!.click();
        flush();
        expect(actions.calls).toEqual([]);
        expect(container.querySelector(":scope .settings-dialog p")?.textContent).toBe(
            "You are already a member of this group because you are a member of a subgroup (leadership). Are you sure you want to join it directly as well?",
        );
        container
            .querySelector<HTMLButtonElement>(":scope .settings-dialog button[type='submit']")!
            .click();
        await next_task();
        flush();
        expect(actions.calls).toEqual([
            ["update_user_group_membership", 24, "members", {add: [11], delete: []}],
        ]);
        expect(container.querySelector(".settings-dialog")).toBeNull();
    });

    it("asks before leaving a group the user could not rejoin", async () => {
        const state = groups_state();
        const leadership = state.user_groups[25]!;
        leadership.can_remove_members_group = 14;
        const {container, actions, update} = await render_overlay("#groups/25/leadership/members", {
            state,
        });
        const leave = (): void => {
            find_by_name(container, "Remove Iago").click();
            flush();
        };
        // Members may join it.
        leave();
        await next_task();
        flush();
        const request = ["update_user_group_membership", 25, "members", {add: [], delete: [11]}];
        expect(actions.calls).toEqual([request]);

        update((draft) => {
            draft.user_groups[25]!.can_join_group = 9;
        });
        leave();
        expect(actions.calls).toHaveLength(1);
        expect(container.querySelector(":scope .dialog-body")?.textContent).toBe(
            "Once you leave this group, you will not be able to rejoin.",
        );
        container
            .querySelector<HTMLButtonElement>(":scope .settings-dialog button[type='submit']")!
            .click();
        await next_task();
        expect(actions.calls).toEqual([request, request]);
    });

    it("disables adding members for users who may not", async () => {
        const {container} = await render_overlay("#groups/24/hamletcharacters/members");
        const hint = (): string | undefined =>
            container.querySelector(".group-settings-hint")?.textContent;
        expect(finder_field(container).placeholder).toBe("Find somebody");
        expect(hint()).toBe("You are not allowed to add members to this group");
        type_in_finder(container, "iago");
        expect(finder_rows(container, "Not in the group")).toEqual([]);
        expect(finder_notes(container)).toEqual(["Nobody in the group is called “iago”."]);
        await go_to("#groups/11/role.3Aadministrators/members");
        expect(finder_field(container).value).toBe("");
        expect(hint()).toBeUndefined();
    });

    it("tells a role's ID, and whether the user has it", async () => {
        const {container} = await render_overlay("#groups/11/role.3Aadministrators/general");
        expect(container.querySelector(".channel-settings-creation")?.textContent).toBe(
            "Group ID: 11.",
        );
        await go_to("#groups/11/role.3Aadministrators/members");
        const status = (): string | undefined =>
            container.querySelector(".group-membership-status")?.textContent;
        expect(status()).toBe("You have this role.");
        await go_to("#groups/12/role.3Amoderators/members");
        expect(status()).toBe(
            "You have this role because you have a higher role (Administrators).",
        );
        await go_to("#groups/10/role.3Aowners/members");
        expect(status()).toBe("You do not have this role.");
    });

    it("adds the members of a group in place of the group", async () => {
        const state = admin_state();
        state.user_groups[25] = {
            ...state.user_groups[25]!,
            members: [8, 11],
            direct_subgroup_ids: [26],
        };
        state.user_groups[26] = make_user_group({id: 26, name: "interns", members: []});
        state.user_groups[27] = make_user_group({id: 27, name: "princes", members: [8]});
        const {container, actions, update} = await render_overlay(
            "#groups/24/hamletcharacters/members",
            {state},
        );
        type_in_finder(container, "leadership");
        expect(finder_rows(container, "Not in the group")).toEqual([
            "leadership | 2 people | Enter | Add its members | Add",
        ]);
        find_by_name(container, "Add its members leadership").click();
        await next_task();
        flush();
        expect(actions.calls).toEqual([
            ["update_user_group_membership", 24, "members", {add: [11], delete: []}],
            ["update_user_group_membership", 24, "subgroups", {add: [26], delete: []}],
        ]);
        update((draft) => {
            draft.user_groups[24]!.members.push(11);
            draft.user_groups[24]!.direct_subgroup_ids.push(26);
        });
        expect(finder_rows(container, "Added just now")).toEqual([
            "leadership | Added: Iago and interns. | Already a member: King Hamlet. | Undo",
        ]);
        find_by_name(container, "Undo leadership").click();
        await next_task();
        flush();
        expect(actions.calls.slice(2)).toEqual([
            ["update_user_group_membership", 24, "members", {add: [], delete: [11]}],
            ["update_user_group_membership", 24, "subgroups", {add: [], delete: [26]}],
        ]);

        type_in_finder(container, "princes");
        find_by_name(container, "Add its members princes").click();
        await next_task();
        flush();
        expect(finder_rows(container, "Added just now")).toEqual([
            "princes | All users were already members.",
        ]);
        expect(actions.calls).toHaveLength(4);
        // An empty group has nothing to put in its place.
        type_in_finder(container, "interns");
        expect(finder_rows(container, "Not in the group")).toEqual([]);
        await go_to("#groups/25/leadership/members");
        expect(finder_rows(container, "Added just now")).toEqual([]);
    });

    it("can put a group's members in its place in a new group", async () => {
        const state = admin_state();
        state.user_groups[25] = {...state.user_groups[25]!, members: [12]};
        const {container} = await render_overlay("#groups/new", {state});
        type(container.querySelector<HTMLInputElement>(".field-input")!, "Gravediggers");
        container
            .querySelector<HTMLFormElement>(".create-group-form")!
            .dispatchEvent(new SubmitEvent("submit", {bubbles: true, cancelable: true}));
        flush();
        choose_suggestion(
            container.querySelector<HTMLInputElement>(
                ":scope .create-group-form .member-pill-input",
            )!,
            "leadership",
        );
        const names = (): string[] =>
            [...container.querySelectorAll(":scope .create-group-form .member-table-name")].map(
                (name) => name.textContent,
            );
        expect(names()).toEqual(["leadership", "Iago(you)"]);
        container
            .querySelector<HTMLButtonElement>(":scope .create-group-form .pill-expand")!
            .click();
        flush();
        expect(names()).toEqual(["Iago(you)", "Othello, the Moor of Venice"]);
    });

    it("adds the subscribers of a #channel to a group", async () => {
        const state = admin_state();
        state.channels = {
            9: make_channel({stream_id: 9, name: "Denmark"}),
            10: make_channel({stream_id: 10, name: "Verona"}),
        };
        state.users[13] = make_user({user_id: 13, full_name: "Yorick", is_active: false});
        state.channel_subscribers = {
            9: {status: "loaded", subscribed: {8: true, 11: true, 12: false, 13: true}},
            10: {status: "failed", subscribed: {}},
        };
        const {container, actions, update} = await render_overlay(
            "#groups/24/hamletcharacters/members",
            {
                state,
            },
        );
        type_in_finder(container, "#den");
        find_by_name(container, "Add #Denmark").click();
        await next_task();
        flush();
        expect(actions.calls).toEqual([
            ["load_channel_subscribers", 9],
            ["update_user_group_membership", 24, "members", {add: [11], delete: []}],
        ]);
        update((draft) => {
            draft.user_groups[24]!.members.push(11);
        });
        expect(finder_rows(container, "Added just now")).toEqual([
            "#Denmark | Added: Iago. | Already a member: King Hamlet. | Ignored deactivated users: Yorick. | Undo",
        ]);

        type_in_finder(container, "#ver");
        find_by_name(container, "Add #Verona").click();
        await next_task();
        flush();
        expect(container.querySelector(":scope .member-finder [role='alert']")?.textContent).toBe(
            "Failed to fetch subscribers of #Verona. Remove the channel and try again.",
        );
    });

    it("previews the members of a new group", async () => {
        const state = groups_state();
        state.channels = {9: make_channel({stream_id: 9, name: "Denmark"})};
        state.channel_subscribers = {9: {status: "loaded", subscribed: {8: true, 11: true}}};
        const {container, actions} = await render_overlay("#groups/new", {state});
        type(container.querySelector<HTMLInputElement>(".field-input")!, "Gravediggers");
        container
            .querySelector<HTMLFormElement>(".create-group-form")!
            .dispatchEvent(new SubmitEvent("submit", {bubbles: true, cancelable: true}));
        flush();
        const names = (): string[] =>
            [...container.querySelectorAll(".member-table-name")].map((name) => name.textContent);
        const input = container.querySelector<HTMLInputElement>(".member-pill-input")!;
        choose_suggestion(input, "leader");
        choose_suggestion(input, "#den");
        await next_task();
        flush();
        expect(names()).toEqual(["leadership", "Iago(you)", "King Hamlet"]);
        // The pills stay, to take back what they add.
        const pills = (): string[] =>
            [...container.querySelectorAll(".pill-name")].map((name) => name.textContent);
        expect(pills()).toEqual(["Iago", "leadership", "Denmark"]);

        find_by_name(
            container.querySelector(".member-table-row")!.parentElement!,
            "Remove leadership",
        ).click();
        flush();
        find_by_name(
            container.querySelector(".member-table-row")!.parentElement!,
            "Remove Iago(you)",
        ).click();
        flush();
        // Those removed stay crossed out, to add back.
        const removed = (): string[] =>
            [
                ...container.querySelectorAll(
                    ":scope .member-table-row-removed .member-table-name",
                ),
            ].map((name) => name.textContent);
        expect(names()).toEqual(["leadership", "Iago(you)", "King Hamlet"]);
        expect(removed()).toEqual(["leadership", "Iago(you)"]);
        find_by_name(container, "Add Iago(you)").click();
        flush();
        expect(removed()).toEqual(["leadership"]);
        container
            .querySelector<HTMLFormElement>(".create-group-form")!
            .dispatchEvent(new SubmitEvent("submit", {bubbles: true, cancelable: true}));
        await next_task();
        expect(actions.calls.at(-1)).toEqual([
            "create_user_group",
            expect.objectContaining({members: [11, 8], subgroups: []}),
        ]);
    });

    it("does not create a group without the subscribers of a channel that failed to load", async () => {
        const state = groups_state();
        state.channels = {9: make_channel({stream_id: 9, name: "Denmark"})};
        state.channel_subscribers = {9: {status: "failed", subscribed: {}}};
        const {container, actions} = await render_overlay("#groups/new", {state});
        type(container.querySelector<HTMLInputElement>(".field-input")!, "Gravediggers");
        const submit = (): void => {
            container
                .querySelector<HTMLFormElement>(".create-group-form")!
                .dispatchEvent(new SubmitEvent("submit", {bubbles: true, cancelable: true}));
            flush();
        };
        submit();
        choose_suggestion(container.querySelector<HTMLInputElement>(".member-pill-input")!, "#den");
        submit();
        await next_task();
        flush();
        expect(container.querySelector(".create-channel-error")?.textContent).toBe(
            "Failed to fetch subscribers of #Denmark. Remove the channel and try again.",
        );
        expect(actions.calls.map(([name]) => name)).not.toContain("create_user_group");
    });

    it("lists the permissions given to a group", async () => {
        const state = groups_state();
        state.settings_data["realm_can_create_groups"] = {
            direct_members: [],
            direct_subgroups: [25],
        };
        state.settings_data["realm_can_create_bots_group"] = 14;
        state.settings_data["realm_can_set_topics_policy_group"] = 25;
        state.user_groups[24]!.can_add_members_group = 25;
        state.channels = {
            9: make_channel({stream_id: 9, name: "Denmark", can_send_message_group: 25}),
        };
        state.unsubscribed_channels = {
            11: make_channel_info({
                stream_id: 11,
                name: "core",
                can_send_message_group: 14,
                can_administer_channel_group: {direct_members: [8], direct_subgroups: [25]},
            }),
        };
        const {container} = await render_overlay("#groups/25/leadership/permissions", {state});
        const sections = (): string[] =>
            [...container.querySelectorAll(".group-assigned-permissions")].map(
                (section) => section.textContent,
            );
        expect(sections()).toEqual([
            "Organization permissionsChannel permissionsWho can configure the per-channel general chat topic configuration (also requires being a channel administrator)You are not allowed to remove this permission.Group permissionsWho can create user groupsYou are not allowed to remove this permission.",
            "Channel permissionscoreWho can administer this channelDenmarkWho can post to this channelYou are not allowed to remove this permission.",
            "User group permissionshamletcharactersWho can add members to this groupYou are not allowed to remove this permission.",
        ]);
        expect(
            container
                .querySelector(":scope .group-assigned-permission-owner a")
                ?.getAttribute("href"),
        ).toBe("#channels/11/core/permissions");

        // Administrators are in the group of members, which only says
        // something to those who could take the permission away.
        await go_to("#groups/11/role.3Aadministrators/permissions");
        expect(sections()[0]).toContain(
            "Who can create any botYou are not allowed to remove this permission.",
        );
        rendered!.update((draft) => {
            draft.users[11]!.role = 200;
        });
        expect(sections()[0]).toContain(
            "Who can create any botThis group has this permission because it's a subgroup of Everyone except guests.",
        );

        rendered!.update((draft) => {
            draft.user_groups[26]!.deactivated = false;
        });
        await go_to("#groups/26/retired/permissions");
        expect(container.querySelector(".group-settings-empty")?.textContent).toBe(
            "This group has no assigned permissions.",
        );
    });

    it("opens rows on the last chosen tab, but no permissions of a deactivated group", async () => {
        const {container} = await render_overlay("#groups/26/retired/permissions");
        const selected = (): string | undefined =>
            container.querySelector(":scope .group-settings-tabs [aria-current]")?.textContent;
        expect(selected()).toBe("General");
        await go_to("#groups/24/hamletcharacters/general");
        [...container.querySelectorAll<HTMLElement>(":scope .group-settings-tabs a")]
            .find((tab) => tab.textContent.startsWith("Members"))!
            .click();
        await go_to("#groups/24/hamletcharacters/members");
        expect(selected()).toBe("Members 2");
        const link = (): string | null | undefined =>
            row(container, 24).querySelector(".channels-overlay-row-link")?.getAttribute("href");
        expect(link()).toBe("#groups/24/hamletcharacters/members");
        remember_group_settings_tab("general");
        flush();
        expect(link()).toBe("#groups/24/hamletcharacters/general");
    });

    describe("removing permissions from a group", () => {
        const input_of = (container: HTMLElement, label: string): HTMLInputElement => {
            const row = [...container.querySelectorAll(".group-assigned-permission")].find((item) =>
                item.textContent.startsWith(label),
            );
            return row!.querySelector("input")!;
        };
        const uncheck = (container: HTMLElement, label: string): void => {
            input_of(container, label).click();
            flush();
        };
        const buttons = (container: HTMLElement): (string | null)[] =>
            [...container.querySelectorAll(":scope .settings-save-discard button")].map(
                (button) => button.textContent,
            );
        const save = async (container: HTMLElement): Promise<void> => {
            container
                .querySelector<HTMLButtonElement>(":scope .settings-save-discard button")!
                .click();
            await next_task();
            flush();
        };

        it("removes organization permissions", async () => {
            const state = groups_state();
            state.users[11]!.role = 200;
            state.settings_data["realm_can_create_bots_group"] = 25;
            state.settings_data["realm_can_add_custom_emoji_group"] = {
                direct_members: [8],
                direct_subgroups: [24, 25],
            };
            state.settings_data["realm_can_summarize_topics_group"] = {
                direct_members: [],
                direct_subgroups: [25],
            };
            // Only owners may change it, and Iago is an administrator.
            state.settings_data["realm_can_create_groups"] = 25;
            state.settings_data["realm_can_create_public_channel_group"] = 25;
            const configs = state.realm.server_supported_permission_settings;
            state.realm.server_supported_permission_settings = {
                ...configs,
                realm: {
                    ...configs.realm,
                    can_create_public_channel_group: {
                        ...configs.realm["can_create_public_channel_group"]!,
                        allow_nobody_group: false,
                    },
                },
            };
            const fetch_mock = stub_fetch_sequence([success()]);
            const {container, update} = await render_overlay("#groups/25/leadership/permissions", {
                state,
            });
            expect(input_of(container, "Who can create user groups").disabled).toBe(true);
            expect(container.textContent).toContain(
                "You are not allowed to remove this permission.",
            );
            expect(input_of(container, "Who can create public channels").disabled).toBe(true);
            expect(container.textContent).toContain(
                "This permission cannot be removed, as it would mean that nobody is allowed to take this action.",
            );

            uncheck(container, "Who can create any bot");
            expect(buttons(container)).toEqual(["Save changes", "Discard"]);
            // Unsaved changes stay while another tab shows.
            await go_to("#groups/25/leadership/general");
            await go_to("#groups/25/leadership/permissions");
            expect(input_of(container, "Who can create any bot").checked).toBe(false);
            expect(buttons(container)).toEqual(["Save changes", "Discard"]);
            container
                .querySelectorAll<HTMLButtonElement>(":scope .settings-save-discard button")[1]!
                .click();
            flush();
            expect(input_of(container, "Who can create any bot").checked).toBe(true);
            expect(buttons(container)).toEqual([]);

            uncheck(container, "Who can create any bot");
            uncheck(container, "Who can add custom emoji");
            uncheck(container, "Who can use AI summaries");
            await save(container);
            expect(requests_of(fetch_mock)).toEqual([
                {
                    method: "PATCH",
                    path: "/realm",
                    params: {
                        can_create_bots_group: '{"new":9,"old":25}',
                        can_add_custom_emoji_group:
                            '{"new":{"direct_members":[8],"direct_subgroups":[24]},"old":{"direct_members":[8],"direct_subgroups":[24,25]}}',
                        can_summarize_topics_group:
                            '{"new":9,"old":{"direct_members":[],"direct_subgroups":[25]}}',
                    },
                },
            ]);

            // The event takes the permission off the list.
            uncheck(container, "Who can create any bot");
            update((draft) => {
                draft.settings_data["realm_can_create_bots_group"] = 9;
            });
            expect(container.textContent).not.toContain("Who can create any bot");
            expect(buttons(container)).toEqual([]);
        });

        it("removes channel permissions", async () => {
            const state = groups_state();
            state.users[11]!.role = 200;
            state.channels = {
                9: make_channel({stream_id: 9, name: "Denmark", can_send_message_group: 25}),
            };
            const fetch_mock = stub_fetch_sequence([
                [400, {result: "error", code: "BAD_REQUEST", msg: "Old value does not match"}],
            ]);
            const {container} = await render_overlay("#groups/25/leadership/permissions", {state});
            uncheck(container, "Who can post to this channel");
            await save(container);
            expect(requests_of(fetch_mock)).toEqual([
                {
                    method: "PATCH",
                    path: "/streams/9",
                    params: {can_send_message_group: '{"new":9,"old":25}'},
                },
            ]);
            expect(container.querySelector("[role='alert']")?.textContent).toBe(
                "Old value does not match",
            );
            expect(input_of(container, "Who can post to this channel").checked).toBe(false);
        });

        it("removes permissions on other groups", async () => {
            const state = admin_state();
            state.user_groups[24]!.can_add_members_group = 25;
            state.user_groups[24]!.can_join_group = 25;
            const {container, actions} = await render_overlay("#groups/25/leadership/permissions", {
                state,
            });
            uncheck(container, "Who can add members to this group");
            uncheck(container, "Who can join this group");
            await save(container);
            expect(actions.calls).toEqual([
                [
                    "update_user_group",
                    24,
                    {
                        permissions: [
                            {setting: "can_add_members_group", new_value: 9, old_value: 25},
                            {setting: "can_join_group", new_value: 9, old_value: 25},
                        ],
                    },
                ],
            ]);
        });

        it("says once that none can be removed", async () => {
            const state = groups_state();
            state.users[state.current_user_id]!.role = 400;
            state.settings_data["realm_can_create_bots_group"] = 25;
            state.settings_data["realm_can_create_groups"] = 25;
            const {container} = await render_overlay("#groups/25/leadership/permissions", {state});
            expect(container.querySelector(".group-settings-details")?.textContent).toBe(
                "You are not allowed to remove these permissions.",
            );
            expect(container.textContent).not.toContain("remove this permission");
            expect(input_of(container, "Who can create any bot").disabled).toBe(true);
        });
    });

    it("leaves out the channel settings an older server does not have", async () => {
        const state = groups_state();
        state.realm.zulip_feature_level = 400;
        state.channels = {
            9: make_channel({
                stream_id: 9,
                name: "Denmark",
                can_send_message_group: 25,
                can_create_topic_group: 25,
                can_resolve_topics_group: 25,
            }),
        };
        const {container} = await render_overlay("#groups/25/leadership/permissions", {state});
        expect(
            [...container.querySelectorAll(".group-assigned-permission")].map(
                (permission) => permission.textContent,
            ),
        ).toEqual(["Who can post to this channel"]);
    });

    it("creates a group and opens it", async () => {
        const {container, actions, update} = await render_overlay("#groups/new");
        const name = container.querySelector<HTMLInputElement>(
            ":scope .create-group-form .field-input",
        )!;
        expect(document.activeElement).toBe(name);
        const submit = (): void => {
            container
                .querySelector<HTMLFormElement>(".create-group-form")!
                .dispatchEvent(new SubmitEvent("submit", {bubbles: true, cancelable: true}));
            flush();
        };
        submit();
        expect(container.querySelector(".field-note-text")?.textContent).toBe(
            "Choose a name for the new user group.",
        );
        type(name, "Hamletcharacters");
        expect(container.querySelector(".field-note-text")?.textContent).toBe(
            "A user group with this name already exists.",
        );
        type(name, " Gravediggers ");
        submit();
        // The creator is a member, and administers the group.
        expect(
            [...container.querySelectorAll(":scope .create-group-form .member-table-name")].map(
                (name) => name.textContent,
            ),
        ).toEqual(["Iago(you)"]);
        choose_suggestion(
            container.querySelector<HTMLInputElement>(
                ":scope .create-group-form .member-pill-input",
            )!,
            "othello",
        );
        // Going back and on again keeps the members, and Enter creates.
        container.querySelector<HTMLButtonElement>(".create-channel-back")!.click();
        flush();
        expect(document.activeElement).toBe(
            container.querySelector(":scope .create-group-form .field-input"),
        );
        submit();
        const members = container.querySelector<HTMLInputElement>(
            ":scope .create-group-form .member-pill-input",
        )!;
        expect(document.activeElement).toBe(members);
        members.dispatchEvent(new KeyboardEvent("keydown", {key: "Enter", bubbles: true}));
        await next_task();
        expect(actions.calls).toEqual([
            [
                "create_user_group",
                {
                    name: "Gravediggers",
                    description: "",
                    members: [11, 12],
                    subgroups: [],
                    permissions: {
                        can_manage_group: {direct_members: [11], direct_subgroups: []},
                        can_mention_group: 15,
                        can_add_members_group: {direct_members: [11], direct_subgroups: []},
                        can_remove_members_group: 9,
                        can_join_group: 9,
                        can_leave_group: 15,
                    },
                },
            ],
        ]);
        update((draft) => {
            draft.user_groups[30] = make_user_group({id: 30, name: "Gravediggers"});
        });
        await next_task();
        expect(window.location.hash).toBe("#groups/30/Gravediggers/general");
    });

    it("waits for a member's half-typed name", async () => {
        const {container, actions} = await render_overlay("#groups/new");
        const submit = (): void => {
            container
                .querySelector<HTMLFormElement>(".create-group-form")!
                .dispatchEvent(new SubmitEvent("submit", {bubbles: true, cancelable: true}));
            flush();
        };
        type(container.querySelector(":scope .create-group-form .field-input")!, "Gravediggers");
        submit();
        const members = container.querySelector<HTMLInputElement>(
            ":scope .create-group-form .member-pill-input",
        )!;
        members.focus();
        type(members, "oth");
        members.blur();
        flush();
        expect(members.ariaInvalid).toBe("true");
        submit();
        expect(actions.calls).toEqual([]);
        type(members, "");
        submit();
        expect(actions.calls.map(([name]) => name)).toEqual(["create_user_group"]);
    });

    it("says why a group was not created, and keeps the form", async () => {
        const {container} = await render_overlay("#groups/new", {
            state: admin_state(),
            actions: {
                async create_user_group() {
                    await Promise.resolve();
                    throw new ApiError({
                        msg: "Internal Server Error",
                        code: "INTERNAL_SERVER_ERROR",
                        http_status: 500,
                    });
                },
            },
        });
        const form = container.querySelector<HTMLFormElement>(".create-group-form")!;
        const submit = (): void => {
            form.requestSubmit();
            flush();
        };
        const alert = (): string | undefined => form.querySelector("[role='alert']")?.textContent;
        type(form.querySelector("input")!, "Gravediggers");
        submit();
        submit();
        await next_task();
        flush();
        expect(alert()).toBe("Error creating user group.");
        expect(form.querySelector(".member-table-name")?.textContent).toBe("Iago(you)");
    });

    it("offers to rename a deactivated group that has the new group's name", async () => {
        const state = admin_state();
        const {container, actions, update} = await render_overlay("#groups/new", {state});
        const name = container.querySelector<HTMLInputElement>(".field-input")!;
        const error = (): string | undefined =>
            container.querySelector(".field-note-text")?.textContent;
        type(name, "Leadership");
        expect(error()).toBe("A user group with this name already exists.");
        expect(container.querySelector(".create-group-rename")).toBeNull();
        type(name, "Retired");
        expect(error()).toBe("A deactivated user group with this name already exists.");
        container.querySelector<HTMLButtonElement>(".create-group-rename")!.click();
        flush();
        const dialog = container.querySelector(".settings-dialog")!;
        expect(dialog.querySelector(".dialog-title")?.textContent).toBe(
            "Rename retired (deactivated)",
        );
        type(dialog.querySelector("input")!, "retired 2025");
        dialog.querySelector<HTMLButtonElement>("button[type='submit']")!.click();
        await next_task();
        flush();
        expect(actions.calls).toEqual([["update_user_group", 26, {name: "retired 2025"}]]);
        expect(container.querySelector(".settings-dialog")).toBeNull();
        update((draft) => {
            draft.user_groups[26]!.name = "retired 2025";
        });
        expect(error()).toBeUndefined();
        expect(container.querySelector(".create-group-rename")).toBeNull();
    });

    it("hides creation from users who may not create groups", async () => {
        const state = groups_state();
        state.current_user_id = 12;
        state.users[12] = make_user({user_id: 12, full_name: "Othello", role: 400});
        state.realm.realm_can_create_groups = 11;
        const {container} = await render_overlay("#groups/new", {state});
        expect(container.querySelector(".create-group-form")).toBeNull();
        expect(container.querySelector('a[href="#groups/new"]')).toBeNull();
        expect(container.querySelector(".groups-overlay-permission-text")?.textContent).toBe(
            "You do not have permission to create user groups.",
        );
    });

    it("says that a limited plan has no groups of its own", async () => {
        const state = groups_state();
        state.settings_data = {zulip_plan_is_not_limited: false};
        const {container} = await render_overlay("#groups/your", {state});
        expect(
            container.querySelector(":scope .channels-overlay-settings-empty .settings-banner")
                ?.textContent,
        ).toBe("Available on Zulip Cloud Standard.");
    });

    it("does not open for guests", async () => {
        const state = groups_state();
        state.users[11] = make_user({user_id: 11, full_name: "Iago", is_guest: true});
        const {container} = await render_overlay("#groups/all", {state});
        expect(container.querySelector(".groups-overlay")).toBeNull();
        expect(window.location.hash).toBe("#inbox");
    });
});
