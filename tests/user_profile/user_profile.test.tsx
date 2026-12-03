import {flush} from "solid-js";
import {afterEach, describe, expect, it} from "vitest";

import {ApiError} from "../../src/api/client.ts";
import type {AppActions, AppState} from "../../src/state/types.ts";
import {UserProfileOverlay, open_user_profile} from "../../src/user_profile/user_profile.tsx";
import {
    make_app_state,
    make_channel_info,
    make_user,
    make_user_group,
} from "../fixtures/app_state.ts";
import type {RenderedApp} from "../fixtures/render_with_app.tsx";
import {render_with_app} from "../fixtures/render_with_app.tsx";

let rendered: RenderedApp | undefined;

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

// The dev server's system groups that permissions read: Iago (11) is
// an administrator when admin is set.
function profile_state(options: {admin?: boolean} = {}): AppState {
    const state = make_app_state({
        unsubscribed_channels: {
            20: make_channel_info({stream_id: 20, name: "Scotland"}),
            21: make_channel_info({stream_id: 21, name: "Rome", invite_only: true}),
        },
        custom_profile_fields: [
            {
                id: 1,
                type: 1,
                order: 1,
                name: "Phone",
                field_data: "",
                display_in_profile_summary: true,
            },
            {
                id: 2,
                type: 2,
                order: 2,
                name: "Biography",
                field_data: "",
                display_in_profile_summary: false,
            },
            {
                id: 3,
                type: 5,
                order: 3,
                name: "Website",
                field_data: "",
                display_in_profile_summary: false,
            },
            {
                id: 4,
                type: 6,
                order: 4,
                name: "Mentor",
                field_data: "",
                display_in_profile_summary: false,
            },
            {
                id: 5,
                type: 4,
                order: 5,
                name: "Birthday",
                field_data: "",
                display_in_profile_summary: false,
            },
            {
                id: 6,
                type: 7,
                order: 6,
                name: "GitHub",
                field_data: '{"subtype":"github"}',
                display_in_profile_summary: false,
            },
        ],
        user_groups: {
            10: make_user_group({id: 10, name: "role:owners", is_system_group: true}),
            11: make_user_group({
                id: 11,
                name: "role:administrators",
                is_system_group: true,
                members: options.admin === true ? [11] : [],
                direct_subgroup_ids: [10],
            }),
            14: make_user_group({
                id: 14,
                name: "role:members",
                is_system_group: true,
                members: [8, 11, 12],
                direct_subgroup_ids: [11],
            }),
            30: make_user_group({id: 30, name: "hamletcharacters", members: [8]}),
            31: make_user_group({id: 31, name: "leadership", direct_subgroup_ids: [30]}),
            32: make_user_group({id: 32, name: "support", can_add_members_group: 14}),
        },
    });
    state.users[8] = make_user({
        user_id: 8,
        full_name: "King Hamlet",
        email: "hamlet@zulip.com",
        delivery_email: "hamlet@zulip.com",
        role: 300,
        date_joined: "2026-01-31T12:00:00+00:00",
        timezone: "UTC",
        profile_data: {
            1: {value: "+1-555", rendered_value: "<p>+1-555</p>"},
            2: {value: "To be", rendered_value: "<p>To <strong>be</strong></p>"},
            3: {value: "https://zulip.com", rendered_value: null},
            4: {value: "[12]", rendered_value: null},
            5: {value: "2000-01-31", rendered_value: null},
            6: {value: "hamlet", rendered_value: null},
        },
    });
    state.users[30] = make_user({
        user_id: 30,
        full_name: "Welcome Bot",
        is_bot: true,
        bot_type: 1,
        bot_owner_id: 11,
    });
    if (options.admin === true) {
        state.users[11] = {...state.users[11]!, role: 200};
    }
    state.presences = {};
    return state;
}

async function render_profile(
    hash: string,
    options: {state?: AppState; actions?: Partial<AppActions>} = {},
): Promise<RenderedApp> {
    window.location.hash = "#narrow/channel/9-Denmark";
    await next_task();
    rendered = render_with_app(() => <UserProfileOverlay />, {
        state: options.state ?? profile_state(),
        ...(options.actions !== undefined && {actions: options.actions}),
    });
    await go_to(hash);
    return rendered;
}

function dialog(): HTMLDialogElement | null {
    return document.querySelector<HTMLDialogElement>("dialog.user-profile");
}

function text_of(selector: string): string | undefined {
    return dialog()?.querySelector(selector)?.textContent ?? undefined;
}

function click(selector: string): void {
    const element = dialog()?.querySelector<HTMLElement>(selector);
    if (element === null || element === undefined) {
        throw new Error(`No ${selector}`);
    }
    element.click();
    flush();
}

function tab(name: string): void {
    click(`.user-profile-tab[data-tab='${name}']`);
}

function tab_labels(): string[] {
    return [...(dialog()?.querySelectorAll(".user-profile-tab") ?? [])].map(
        (element) => element.textContent,
    );
}

describe("UserProfileOverlay", () => {
    it("opens at #user/ID over the view, and closes back to it", async () => {
        await render_profile("#user/8");
        expect(dialog()?.open).toBe(true);
        expect(text_of(".user-profile-name")).toBe("King Hamlet");
        expect(text_of(".user-profile-role-badge")).toBe("Moderator");
        expect(text_of(".user-profile-last-seen")).toBe("Not active in the last year");
        expect(tab_labels()).toEqual(["Profile", "Channels", "User groups"]);
        click(".user-profile-close");
        await next_task();
        expect(window.location.hash).toBe("#narrow/channel/9-Denmark");
        flush();
        expect(dialog()).toBeNull();
    });

    it("shows the details and every kind of profile field", async () => {
        await render_profile("#user/8");
        expect(text_of(".user-profile-email dd")).toBe("hamlet@zulip.com");
        expect(text_of(".user-profile-user-id dd")).toBe("8");
        expect(text_of(".user-profile-role dd")).toBe("Moderator");
        expect(text_of(".user-profile-date-joined dd")).toBe("Jan 31, 2026");
        expect(text_of(".user-profile-local-time dt")).toBe("Local time");
        const fields = [...(dialog()?.querySelectorAll(".user-profile-custom-field") ?? [])];
        expect(fields.map((field) => field.querySelector("dt")?.textContent)).toEqual([
            "Phone",
            "Biography",
            "Website",
            "Mentor",
            "Birthday",
            "GitHub",
        ]);
        expect(fields[1]?.querySelector("strong")?.textContent).toBe("be");
        expect(fields[2]?.querySelector("a")?.getAttribute("href")).toBe("https://zulip.com");
        expect(fields[3]?.querySelector("a")?.getAttribute("href")).toBe("#user/12");
        expect(fields[3]?.textContent).toContain("Othello, the Moor of Venice");
        expect(fields[4]?.querySelector("dd")?.textContent).toBe("Jan 31, 2000");
        expect(fields[5]?.querySelector("a")?.getAttribute("href")).toBe(
            "https://github.com/hamlet",
        );
    });

    it("updates live from events", async () => {
        const app = await render_profile("#user/8");
        app.update((draft) => {
            draft.users[8]!.full_name = "Prince Hamlet";
            draft.users[8]!.is_active = false;
            draft.users[8]!.profile_data = {};
            draft.user_status_texts[8] = "In a meeting";
        });
        expect(text_of(".user-profile-name")).toBe("Prince Hamlet");
        expect(text_of(".user-profile-deactivated")).toBe("This user has been deactivated.");
        expect(text_of(".user-profile-status")).toBe("In a meeting");
        expect(dialog()?.querySelectorAll(".user-profile-custom-field")).toHaveLength(0);
    });

    it("shows a bot's type and owner", async () => {
        await render_profile("#user/30");
        expect(text_of(".user-profile-role-badge")).toBe("Bot (member)");
        expect(text_of(".user-profile-bot-type dd")).toBe("Generic bot");
        expect(dialog()?.querySelector(":scope .user-profile-owner a")?.getAttribute("href")).toBe(
            "#user/11",
        );
        // Iago owns the bot, so may manage it.
        expect(tab_labels()).toContain("Manage bot");
    });

    it("tells when there is no such user", async () => {
        await render_profile("#user/999");
        expect(dialog()?.querySelector(".user-profile-error-title")?.textContent).toBe(
            "No user found",
        );
        await go_to("#user/x");
        expect(dialog()?.querySelector(".user-profile-error-title")).not.toBeNull();
        click(".user-profile-error-buttons button");
        await next_task();
        expect(window.location.hash).toBe("#narrow/channel/9-Denmark");
    });

    it("moves between tabs with the arrow keys", async () => {
        await render_profile("#user/8");
        const tabs = dialog()!.querySelector(".user-profile-tabs")!;
        tabs.dispatchEvent(new KeyboardEvent("keydown", {key: "ArrowRight", bubbles: true}));
        flush();
        expect(dialog()?.querySelector(".user-profile-panel")?.getAttribute("data-tab")).toBe(
            "channels",
        );
        tabs.dispatchEvent(new KeyboardEvent("keydown", {key: "ArrowLeft", bubbles: true}));
        flush();
        tabs.dispatchEvent(new KeyboardEvent("keydown", {key: "ArrowLeft", bubbles: true}));
        flush();
        expect(dialog()?.querySelector(".user-profile-panel")?.getAttribute("data-tab")).toBe(
            "groups",
        );
    });

    it("opens at a tab from open_user_profile", async () => {
        const app = await render_profile("#feed");
        app.update(() => {
            open_user_profile(8, "groups");
        });
        await next_task();
        flush();
        expect(window.location.hash).toBe("#user/8");
        expect(dialog()?.querySelector(".user-profile-panel")?.getAttribute("data-tab")).toBe(
            "groups",
        );
    });
});

describe("Channels tab", () => {
    it("fetches another user's channels and keeps them live", async () => {
        const app = await render_profile("#user/8");
        tab("channels");
        expect(app.actions.calls).toContainEqual(["load_user_subscriptions", 8]);
        expect(text_of(".user-profile-list-empty")).toBe("Loading…");
        app.update((draft) => {
            draft.user_subscriptions[8] = {status: "loaded", subscribed: {9: true, 20: true}};
        });
        const names = (): string[] =>
            [...(dialog()?.querySelectorAll(".user-profile-row-name") ?? [])].map(
                (element) => element.textContent,
            );
        expect(names()).toEqual(["Denmark", "Scotland"]);
        app.update((draft) => {
            draft.user_subscriptions[8]!.subscribed[20] = false;
        });
        expect(names()).toEqual(["Denmark"]);
        // A member may not unsubscribe others, nor subscribe them.
        expect(dialog()?.querySelector(".user-profile-row-remove")).toBeNull();
        expect(dialog()?.querySelector(".user-profile-add")).toBeNull();
        const filter = dialog()!.querySelector<HTMLInputElement>(".user-profile-filter-input")!;
        filter.value = "zzz";
        filter.dispatchEvent(new Event("input", {bubbles: true}));
        flush();
        expect(text_of(".user-profile-list-empty")).toBe("No matching channels.");
        app.update((draft) => {
            draft.user_subscriptions[8]!.status = "failed";
        });
        expect(text_of(".user-profile-list-empty")).toBe("Failed to load subscribed channels.");
    });

    it("lets administrators subscribe and unsubscribe others", async () => {
        const state = profile_state({admin: true});
        state.user_subscriptions[8] = {status: "loaded", subscribed: {9: true}};
        const app = await render_profile("#user/8", {state});
        tab("channels");
        click(".user-profile-row-remove");
        await next_task();
        expect(app.actions.calls).toContainEqual(["unsubscribe_user", 9, 8]);
        const select = dialog()!.querySelector<HTMLSelectElement>(".user-profile-add-select")!;
        expect([...select.options].map((option) => option.textContent)).toEqual([
            // Administrators get no access to private channels.
            "Select a channel",
            "Scotland",
            "Verona",
        ]);
        select.value = "20";
        select.dispatchEvent(new Event("change", {bubbles: true}));
        flush();
        click(".user-profile-add .user-profile-button-primary");
        await next_task();
        flush();
        expect(app.actions.calls).toContainEqual(["subscribe_user", 20, 8]);
        expect(text_of(".user-profile-notice")).toBe("Subscribed successfully!");
    });

    it("shows the current user's own channels, and errors", async () => {
        const app = await render_profile("#user/11", {
            actions: {
                async unsubscribe_from_channel() {
                    await Promise.resolve();
                    throw new ApiError({msg: "Not allowed", code: "BAD_REQUEST", http_status: 400});
                },
            },
        });
        tab("channels");
        expect(app.actions.calls).not.toContainEqual(["load_user_subscriptions", 11]);
        expect(dialog()?.querySelectorAll(".user-profile-row")).toHaveLength(2);
        click(".user-profile-row-remove");
        await next_task();
        flush();
        expect(text_of(".user-profile-notice-error")).toBe("Not allowed");
    });
});

describe("User groups tab", () => {
    it("lists groups, direct or through subgroups, and adds and removes", async () => {
        const state = profile_state({admin: true});
        state.realm.realm_can_manage_all_groups = 11;
        const app = await render_profile("#user/8", {state});
        tab("groups");
        const rows = [...dialog()!.querySelectorAll(".user-profile-row")];
        expect(rows.map((row) => row.textContent)).toEqual(["hamletcharacters", "leadership"]);
        const indirect = rows[1]!.querySelector<HTMLButtonElement>(".user-profile-row-remove")!;
        expect(indirect.disabled).toBe(true);
        expect(
            rows[1]!
                .querySelector(".user-profile-row-remove-wrapper")
                ?.getAttribute("data-tooltip"),
        ).toBe(
            "This user is a member of leadership because they are a member of a subgroup (hamletcharacters).",
        );
        rows[0]!.querySelector<HTMLButtonElement>(".user-profile-row-remove")!.click();
        await next_task();
        expect(app.actions.calls).toContainEqual(["set_user_group_member", 30, 8, false]);
        const select = dialog()!.querySelector<HTMLSelectElement>(".user-profile-add-select")!;
        expect([...select.options].map((option) => option.textContent)).toEqual([
            "Select a group",
            "leadership",
            "support",
        ]);
        select.value = "32";
        select.dispatchEvent(new Event("change", {bubbles: true}));
        flush();
        click(".user-profile-add .user-profile-button-primary");
        await next_task();
        flush();
        expect(app.actions.calls).toContainEqual(["set_user_group_member", 32, 8, true]);
        app.update((draft) => {
            draft.user_groups[32]!.members.push(8);
        });
        expect([...select.options].map((option) => option.textContent)).toEqual([
            "Select a group",
            "leadership",
        ]);
    });

    it("lets members add others only where the group allows", async () => {
        await render_profile("#user/8");
        tab("groups");
        expect(dialog()?.querySelector(".user-profile-row-remove")).toBeNull();
        const select = dialog()!.querySelector<HTMLSelectElement>(".user-profile-add-select")!;
        expect([...select.options].map((option) => option.textContent)).toEqual([
            "Select a group",
            "support",
        ]);
        expect(text_of(".user-profile-add-heading")).toBe("Add King Hamlet to groups");
    });
});

describe("Manage tab", () => {
    it("is only for administrators and bot owners", async () => {
        await render_profile("#user/8");
        expect(tab_labels()).not.toContain("Manage user");
        expect(dialog()?.querySelector("[data-tooltip='Manage user']")).toBeNull();
    });

    it("saves the name and role, and deactivates", async () => {
        const app = await render_profile("#user/8", {state: profile_state({admin: true})});
        expect(tab_labels()).toContain("Manage user");
        click(".user-profile-header-actions button[data-tooltip='Manage user']");
        const save = (): HTMLButtonElement =>
            dialog()!.querySelector<HTMLButtonElement>("button[type='submit']")!;
        expect(save().disabled).toBe(true);
        const name = dialog()!.querySelector<HTMLInputElement>(
            ":scope .user-profile-manage input",
        )!;
        name.value = "Prince Hamlet ";
        name.dispatchEvent(new Event("input", {bubbles: true}));
        const role = dialog()!.querySelector<HTMLSelectElement>(".user-profile-select")!;
        // Administrators who are not owners may not make owners.
        expect([...role.options].map((option) => option.textContent)).toEqual([
            "Administrator",
            "Moderator",
            "Member",
            "Guest",
        ]);
        role.value = "400";
        role.dispatchEvent(new Event("change", {bubbles: true}));
        flush();
        expect(save().disabled).toBe(false);
        save().click();
        await next_task();
        flush();
        expect(app.actions.calls).toContainEqual([
            "update_user",
            8,
            {full_name: "Prince Hamlet", role: 400},
        ]);
        expect(text_of(".user-profile-saved")).toBe("Saved");

        click(".user-profile-button-danger-subtle");
        expect(text_of(".user-profile-confirm-title")).toBe("Deactivate King Hamlet?");
        click(".user-profile-confirm .user-profile-button-danger");
        await next_task();
        flush();
        expect(app.actions.calls).toContainEqual(["deactivate_user", 8]);
        expect(dialog()?.querySelector(".user-profile-confirm")).toBeNull();
        app.update((draft) => {
            draft.users[8]!.is_active = false;
        });
        expect(text_of(".user-profile-button-success-subtle")).toBe("Reactivate user");
        click(".user-profile-button-success-subtle");
        click(".user-profile-confirm .user-profile-button-primary");
        await next_task();
        expect(app.actions.calls).toContainEqual(["reactivate_user", 8]);
    });

    it("keeps owners' roles and activation to owners", async () => {
        const state = profile_state({admin: true});
        state.users[8]!.role = 100;
        await render_profile("#user/8", {state});
        tab("manage");
        expect(dialog()!.querySelector<HTMLSelectElement>(".user-profile-select")!.disabled).toBe(
            true,
        );
        expect(dialog()?.querySelector(".user-profile-button-danger-subtle")).toBeNull();
    });

    it("keeps the only owner's role", async () => {
        const state = profile_state({admin: true});
        state.users[11]!.role = 100;
        await render_profile("#user/11", {state});
        expect(tab_labels()).toContain("Edit profile");
        tab("manage");
        expect(dialog()!.querySelector<HTMLSelectElement>(".user-profile-select")!.disabled).toBe(
            true,
        );
        expect(text_of(".user-profile-manage-hint")).toBe(
            "Because you are the only organization owner, you cannot change your role.",
        );
        // The current user is not deactivated from here.
        expect(dialog()?.querySelector(".user-profile-button-danger-subtle")).toBeNull();
    });

    it("shows a failed save", async () => {
        await render_profile("#user/8", {
            state: profile_state({admin: true}),
            actions: {
                async update_user() {
                    await Promise.resolve();
                    throw new ApiError({
                        msg: "Name too long",
                        code: "BAD_REQUEST",
                        http_status: 400,
                    });
                },
            },
        });
        tab("manage");
        const name = dialog()!.querySelector<HTMLInputElement>(
            ":scope .user-profile-manage input",
        )!;
        name.value = "Hamlet";
        name.dispatchEvent(new Event("input", {bubbles: true}));
        flush();
        dialog()!.querySelector<HTMLButtonElement>("button[type='submit']")!.click();
        await next_task();
        flush();
        expect(text_of(".user-profile-notice-error")).toBe("Failed: Name too long");
    });
});
