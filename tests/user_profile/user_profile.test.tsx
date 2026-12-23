import {flush} from "solid-js";
import {afterEach, describe, expect, it, vi} from "vitest";

import {ApiError} from "../../src/api/client.ts";
import {PopoverLayer} from "../../src/popovers/popover_layer.tsx";
import type {AppActions, AppState} from "../../src/state/types.ts";
import {UserProfileOverlay} from "../../src/user_profile/user_profile.tsx";
import {open_user_profile} from "../../src/user_profile/user_profile_request.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_channel, make_channel_info} from "../fixtures/example_channel.ts";
import {make_system_group, make_user_group} from "../fixtures/example_group.ts";
import {make_user} from "../fixtures/example_user.ts";
import {stub_fetch_routes, success_response} from "../fixtures/fetch.ts";
import {stub_popover_api} from "../fixtures/popover.ts";
import type {RenderedApp} from "../fixtures/render_with_app.tsx";
import {render_with_app} from "../fixtures/render_with_app.tsx";
import {choose_dropdown_option} from "../fixtures/settings_dropdown.ts";
import {stub_dialogs} from "../fixtures/settings_section.ts";

let rendered: RenderedApp | undefined;

afterEach(async () => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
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
                required: false,
            },
            {
                id: 2,
                type: 2,
                order: 2,
                name: "Biography",
                field_data: "",
                display_in_profile_summary: false,
                required: false,
            },
            {
                id: 3,
                type: 5,
                order: 3,
                name: "Website",
                field_data: "",
                display_in_profile_summary: false,
                required: false,
            },
            {
                id: 4,
                type: 6,
                order: 4,
                name: "Mentor",
                field_data: "",
                display_in_profile_summary: false,
                required: false,
            },
            {
                id: 5,
                type: 4,
                order: 5,
                name: "Birthday",
                field_data: "",
                display_in_profile_summary: false,
                required: false,
            },
            {
                id: 6,
                type: 7,
                order: 6,
                name: "GitHub",
                field_data: '{"subtype":"github"}',
                display_in_profile_summary: false,
                required: false,
            },
        ],
        user_groups: {
            ...make_system_group("owners"),
            ...make_system_group("administrators", {
                members: options.admin === true ? [11] : [],
                direct_subgroup_ids: [10],
            }),
            ...make_system_group("members", {members: [8, 11, 12], direct_subgroup_ids: [11]}),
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
    rendered = render_with_app(
        () => (
            <>
                <UserProfileOverlay />
                <PopoverLayer />
            </>
        ),
        {
            state: options.state ?? profile_state(),
            ...(options.actions !== undefined && {actions: options.actions}),
        },
    );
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
    click(`.segmented-tab[data-tab='${name}']`);
}

function tab_labels(): string[] {
    return [...(dialog()?.querySelectorAll(".segmented-tab") ?? [])].map(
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

    it("leads the current user from their own profile to their settings", async () => {
        await render_profile("#user/11");
        expect(tab_labels()).toEqual(["Profile", "Channels", "User groups"]);
        click('[aria-label="Edit profile"]');
        await next_task();
        flush();
        expect(window.location.hash).toBe("#settings/profile");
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
        app.update((draft) => {
            draft.users[8]!.is_deleted = true;
        });
        expect(text_of(".user-profile-deactivated")).toBe("This user has been deleted.");
    });

    it("shows a bot's type and owner", async () => {
        stub_popover_api();
        await render_profile("#user/30");
        expect(text_of(".user-profile-role-badge")).toBe("Bot (member)");
        expect(text_of(".user-profile-bot-type dd")).toBe("Generic bot");
        dialog()!.querySelector<HTMLElement>(":scope .user-profile-owner button")!.click();
        flush();
        expect(text_of(".user-card-name")).toBe("Iago");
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
        const tabs = dialog()!.querySelector(".segmented-tabs")!;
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
        expect(text_of(".loading-indicator")).toBe("Loading…");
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
        const filter = dialog()!.querySelector<HTMLInputElement>(".filter-field-input")!;
        filter.value = "zzz";
        filter.dispatchEvent(new Event("input", {bubbles: true}));
        flush();
        expect(text_of(".user-profile-list-empty")).toBe("No matching channels.");
        app.update((draft) => {
            draft.user_subscriptions[8]!.status = "failed";
        });
        expect(text_of(".user-profile-list-empty")).toBe("Failed to load subscribed channels.");
    });

    it("lists archived channels", async () => {
        const state = make_app_state();
        state.archived_channels[21] = make_channel({
            stream_id: 21,
            name: "archive",
            is_archived: true,
        });
        state.user_subscriptions[8] = {status: "loaded", subscribed: {9: true, 21: true}};
        await render_profile("#user/8", {state});
        tab("channels");
        const names = [...(dialog()?.querySelectorAll(".user-profile-row-name") ?? [])];
        expect(names.map((name) => name.textContent)).toEqual(["archive", "Denmark"]);
    });

    it("lets guests unsubscribe others where a channel's setting allows it", async () => {
        const state = profile_state();
        state.users[11]!.role = 600;
        state.users[11]!.is_guest = true;
        state.channels[9]!.can_remove_subscribers_group = {
            direct_members: [11],
            direct_subgroups: [],
        };
        state.user_subscriptions[8] = {status: "loaded", subscribed: {9: true}};
        await render_profile("#user/8", {state});
        tab("channels");
        expect(dialog()?.querySelector(".user-profile-row-remove")).not.toBeNull();
    });

    it("lets administrators add others to a private channel they are in", async () => {
        const state = profile_state({admin: true});
        state.channels[9]!.invite_only = true;
        state.user_subscriptions[8] = {status: "loaded", subscribed: {}};
        await render_profile("#user/8", {state});
        tab("channels");
        const select = dialog()!.querySelector<HTMLSelectElement>(".user-profile-add-select")!;
        expect([...select.options].map((option) => option.textContent)).toContain("Denmark");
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
        click(".user-profile-add .action-button-primary");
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

it("says when an account was imported rather than joined", async () => {
    const state = profile_state();
    state.users[8]!.is_imported_stub = true;
    await render_profile("#user/8", {state});
    expect(text_of(".user-profile-date-joined")).toContain("Account imported");
});

describe("unsubscribing from a private channel", () => {
    it("leads to the channel's settings, which ask first", async () => {
        const state = profile_state();
        state.channels = {9: {...state.channels[9]!, invite_only: true}};
        const app = await render_profile("#user/11", {state});
        tab("channels");
        expect(
            dialog()
                ?.querySelector(".user-profile-row-remove-wrapper")
                ?.getAttribute("data-tooltip"),
        ).toBe("Use channel settings to unsubscribe from private channels.");
        click(".user-profile-row-remove");
        await next_task();
        flush();
        expect(window.location.hash).toBe("#channels/9/Denmark/general");
        expect(dialog()).toBeNull();
        expect(app.actions.calls).not.toContainEqual(["unsubscribe_from_channel", 9]);
    });

    it("does so for the last subscriber too", async () => {
        const state = profile_state({admin: true});
        state.channels[9] = {...state.channels[9]!, invite_only: true, subscriber_count: 1};
        state.user_subscriptions[8] = {status: "loaded", subscribed: {9: true}};
        await render_profile("#user/8", {state});
        tab("channels");
        click(".user-profile-row-remove");
        await next_task();
        expect(window.location.hash).toBe("#channels/9/Denmark/general");
    });
});

describe("User groups tab", () => {
    it("names system groups that a group membership comes from", async () => {
        const state = profile_state({admin: true});
        state.realm.realm_can_manage_all_groups = 11;
        state.user_groups[31]!.direct_subgroup_ids = [14];
        await render_profile("#user/8", {state});
        tab("groups");
        expect(
            dialog()!
                .querySelectorAll(".user-profile-row")[1]!
                .querySelector(".user-profile-row-remove-wrapper")
                ?.getAttribute("data-tooltip"),
        ).toContain("a subgroup (Everyone except guests)");
    });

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
        click(".user-profile-add .action-button-primary");
        await next_task();
        flush();
        expect(app.actions.calls).toContainEqual(["set_user_group_member", 32, 8, true]);
        const other_row = document.querySelector("[data-group-id='30']");
        app.update((draft) => {
            draft.user_groups[32]!.members.push(8);
        });
        // The rows of the other groups stay as they are.
        expect(other_row).not.toBeNull();
        expect(document.querySelector("[data-group-id='30']")).toBe(other_row);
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

// The dialog that asks before deactivating or reactivating.
function confirmation(): HTMLDialogElement | null {
    return document.querySelector<HTMLDialogElement>("dialog:not(.user-profile)");
}

async function confirm(): Promise<void> {
    confirmation()!.querySelector<HTMLButtonElement>("button[type='submit']")!.click();
    await next_task();
    flush();
}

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
        const role = dialog()!.querySelector<HTMLSelectElement>(".settings-select")!;
        // Administrators who are not owners may not make owners.
        expect([...role.options].map((option) => option.textContent)).toEqual([
            "Guest",
            "Member",
            "Moderator",
            "Administrator",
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
    });

    it("deactivates and reactivates a user", async () => {
        const fetch_mock = stub_fetch_routes({
            "/json/invites": () => success_response({invites: []}),
            "/json/users/8": () => success_response({}),
            "/json/users/8/reactivate": () => success_response({}),
        });
        const app = await render_profile("#user/8", {state: profile_state({admin: true})});
        tab("manage");
        click(".user-profile-deactivate");
        expect(confirmation()!.textContent).toContain("Deactivate King Hamlet?");
        await confirm();
        expect(fetch_mock).toHaveBeenCalledWith(
            `/json/users/8?actions=${encodeURIComponent("{}")}`,
            expect.objectContaining({method: "DELETE"}),
        );
        expect(confirmation()).toBeNull();
        app.update((draft) => {
            draft.users[8]!.is_active = false;
        });
        expect(text_of(".user-profile-reactivate")).toBe("Reactivate user");
        click(".user-profile-reactivate");
        expect(confirmation()!.textContent).toContain("Reactivate King Hamlet");
        await confirm();
        expect(fetch_mock).toHaveBeenCalledWith(
            "/json/users/8/reactivate",
            expect.objectContaining({method: "POST"}),
        );
    });

    it("saves the custom profile fields that changed", async () => {
        const state = profile_state({admin: true});
        state.settings_data["custom_profile_fields"] = [
            {id: 1, type: 1, order: 1, name: "Phone", hint: "With country code", field_data: ""},
            {id: 2, type: 2, order: 2, name: "Biography", hint: "", field_data: ""},
            {id: 4, type: 6, order: 3, name: "Mentor", hint: "", field_data: ""},
        ];
        const app = await render_profile("#user/8", {state});
        tab("manage");
        const field = (name: string): HTMLElement =>
            [...dialog()!.querySelectorAll<HTMLElement>(".profile-field-input")].find(
                (element) => element.querySelector("label")?.textContent === name,
            )!;
        expect(field("Phone").textContent).toContain("With country code");
        const phone = field("Phone").querySelector("input")!;
        expect(phone.value).toBe("+1-555");
        phone.value = "";
        phone.dispatchEvent(new Event("input", {bubbles: true}));
        flush();
        expect(field("Mentor").textContent).toContain(state.users[12]!.full_name);
        field("Mentor").querySelector<HTMLButtonElement>(".pill-remove")!.click();
        flush();
        dialog()!.querySelector<HTMLButtonElement>("button[type='submit']")!.click();
        await next_task();
        flush();
        expect(app.actions.calls).toContainEqual([
            "update_user",
            8,
            {
                profile_data: [
                    {id: 1, value: ""},
                    {id: 4, value: []},
                ],
            },
        ]);
    });

    it("keeps owners' roles and activation to owners", async () => {
        const state = profile_state({admin: true});
        state.users[8]!.role = 100;
        await render_profile("#user/8", {state});
        tab("manage");
        expect(dialog()!.querySelector<HTMLSelectElement>(".settings-select")!.disabled).toBe(true);
        expect(dialog()?.querySelector(".user-profile-deactivate")).toBeNull();
    });

    it("keeps the only owner's role", async () => {
        const state = profile_state({admin: true});
        state.users[11]!.role = 100;
        await render_profile("#user/11", {state});
        expect(tab_labels()).toContain("Edit profile");
        tab("manage");
        expect(dialog()!.querySelector<HTMLSelectElement>(".settings-select")!.disabled).toBe(true);
        expect(text_of(".user-profile-manage-hint")).toBe(
            "Because you are the only organization owner, you cannot change your role.",
        );
        // The current user is not deactivated from here.
        expect(dialog()?.querySelector(".user-profile-deactivate")).toBeNull();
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

describe("Manage bot tab", () => {
    // Iago (11) owns the Welcome Bot (30) and the outgoing webhook (31).
    function bot_state(admin: boolean): AppState {
        const state = profile_state({admin});
        state.users[30] = {...state.users[30]!, email: "welcome-bot@zulip.com"};
        state.users[31] = make_user({
            user_id: 31,
            full_name: "Alpha hook",
            email: "alpha-bot@zulip.com",
            is_bot: true,
            bot_type: 3,
            bot_owner_id: 11,
        });
        state.settings_data = {
            ...state.settings_data,
            zulip_feature_level: 527,
            realm_url: "http://localhost:9991",
            realm_bot_domain: "zulip.com",
            realm_bots: [
                {
                    user_id: 31,
                    services: [{base_url: "https://example.com/hook", interface: 1, token: "tok"}],
                },
            ],
        };
        return state;
    }

    function form_body(fetch_mock: ReturnType<typeof stub_fetch_routes>, call: number): unknown {
        const body = fetch_mock.mock.calls[call]![1]!.body;
        return body instanceof FormData ? Object.fromEntries(body) : body;
    }

    function input_by_label(label: string): HTMLInputElement | HTMLSelectElement {
        const target = [...dialog()!.querySelectorAll<HTMLLabelElement>("label")].find(
            (element) => element.textContent === label,
        )!;
        return dialog()!.querySelector<HTMLInputElement>(`#${CSS.escape(target.htmlFor)}`)!;
    }

    function save(): HTMLButtonElement {
        return dialog()!.querySelector<HTMLButtonElement>(
            ":scope .user-profile-manage button[type='submit']",
        )!;
    }

    function type_into(input: HTMLInputElement | HTMLSelectElement, value: string): void {
        input.value = value;
        input.dispatchEvent(new Event("input", {bubbles: true}));
        flush();
    }

    it("saves the name, email and owner of a bot", async () => {
        stub_popover_api();
        const fetch_mock = stub_fetch_routes({"/json/bots/30": () => success_response({})});
        await render_profile("#user/30", {state: bot_state(true)});
        tab("manage");
        expect(save().disabled).toBe(true);
        expect(input_by_label("Bot email (a-z, 0-9, and dashes only)").value).toBe("welcome");
        expect(input_by_label("Bot type").value).toBe("Generic bot");
        type_into(input_by_label("Name"), "Hello Bot");
        type_into(input_by_label("Bot email (a-z, 0-9, and dashes only)"), "hello");
        const owner = dialog()!.querySelector<HTMLButtonElement>(".settings-dropdown-button")!;
        expect(owner.textContent).toBe("Iago");
        choose_dropdown_option(owner, "King Hamlet");
        flush();
        // Only for outgoing webhooks.
        expect(dialog()!.querySelector("input[type='url']")).toBeNull();
        save().click();
        await next_task();
        flush();
        expect(fetch_mock.mock.calls[0]![1]!.method).toBe("PATCH");
        expect(form_body(fetch_mock, 0)).toEqual({
            full_name: "Hello Bot",
            short_name: "hello",
            bot_owner_id: "8",
        });
        expect(text_of(".user-profile-saved")).toBe("Saved");
    });

    it("deactivates and reactivates a bot", async () => {
        const fetch_mock = stub_fetch_routes({
            "/json/bots/31": () => success_response({}),
            "/json/users/31/reactivate": () => success_response({}),
        });
        const app = await render_profile("#user/31", {state: bot_state(true)});
        tab("manage");
        click(".user-profile-deactivate");
        expect(confirmation()!.textContent).toContain(
            "A deactivated bot cannot send messages, access data, or take any other action.",
        );
        await confirm();
        expect(fetch_mock).toHaveBeenCalledWith(
            "/json/bots/31",
            expect.objectContaining({method: "DELETE"}),
        );
        app.update((draft) => {
            draft.users[31]!.is_active = false;
        });
        click(".user-profile-reactivate");
        expect(confirmation()!.textContent).toContain("Reactivate Alpha hook");
        await confirm();
        expect(fetch_mock).toHaveBeenCalledWith(
            "/json/users/31/reactivate",
            expect.objectContaining({method: "POST"}),
        );
    });

    it("rejects an invalid email", async () => {
        const fetch_mock = stub_fetch_routes({});
        await render_profile("#user/30", {state: bot_state(true)});
        tab("manage");
        type_into(input_by_label("Bot email (a-z, 0-9, and dashes only)"), "a b");
        save().click();
        await next_task();
        flush();
        expect(fetch_mock).not.toHaveBeenCalled();
        expect(text_of(".user-profile-notice-error")).toBe(
            "Please only use characters that are valid in an email address",
        );
    });

    it("saves an outgoing webhook's service and avatar", async () => {
        const fetch_mock = stub_fetch_routes({"/json/bots/31": () => success_response({})});
        await render_profile("#user/31", {state: bot_state(false)});
        tab("manage");
        // Only administrators change the owner.
        expect(
            dialog()!.querySelector<HTMLButtonElement>(".settings-dropdown-button")!.disabled,
        ).toBe(true);
        const url = input_by_label("Endpoint URL");
        expect(url.value).toBe("https://example.com/hook");
        type_into(url, "https://example.com/new");
        const format = input_by_label("Webhook format");
        format.value = "2";
        format.dispatchEvent(new Event("change", {bubbles: true}));
        vi.stubGlobal("URL", {
            ...URL,
            createObjectURL: () => "blob:avatar",
            revokeObjectURL: vi.fn(),
        });
        const file = new File(["x"], "avatar.png", {type: "image/png"});
        const picker = dialog()!.querySelector<HTMLInputElement>(".settings-avatar-picker-input")!;
        Object.defineProperty(picker, "files", {value: [file]});
        picker.dispatchEvent(new Event("change", {bubbles: true}));
        flush();
        save().click();
        await next_task();
        flush();
        expect(form_body(fetch_mock, 0)).toEqual({
            service_payload_url: '"https://example.com/new"',
            service_interface: "2",
            "file-0": file,
        });
    });

    it("saves an embedded bot's configuration", async () => {
        const fetch_mock = stub_fetch_routes({"/json/bots/32": () => success_response({})});
        const state = bot_state(true);
        state.users[32] = make_user({
            user_id: 32,
            full_name: "Converter",
            email: "converter-bot@zulip.com",
            is_bot: true,
            bot_type: 4,
            bot_owner_id: 11,
        });
        state.settings_data = {
            ...state.settings_data,
            realm_bots: [
                {
                    user_id: 32,
                    services: [{service_name: "giphy", config_data: {key: "abc"}}],
                },
            ],
        };
        await render_profile("#user/32", {state});
        tab("manage");
        const key = input_by_label("key");
        expect(key.value).toBe("abc");
        type_into(key, "xyz");
        save().click();
        await next_task();
        flush();
        expect(form_body(fetch_mock, 0)).toEqual({config_data: '{"key":"xyz"}'});
    });

    it("downloads the zuliprc and opens the API key for its owner", async () => {
        stub_fetch_routes({
            "/json/bots/30/api_key": () => success_response({api_key: "secret"}),
        });
        await render_profile("#user/30", {state: bot_state(false)});
        tab("manage");
        click("button[aria-label='Download zuliprc']");
        expect(dialog()!.querySelector("button[aria-label='Copy zuliprc']")).not.toBeNull();
        const api_key = [...dialog()!.querySelectorAll("button")].find(
            (element) => element.textContent === "API key",
        )!;
        // jsdom has no showModal, which the API key's settings dialog
        // calls.
        stub_dialogs();
        api_key.click();
        flush();
        const key_dialog = document.querySelector("dialog:not(.user-profile)")!;
        expect(key_dialog.querySelector("h2")!.textContent).toBe("API key for Welcome Bot");
    });

    it("generates the URL of an integration for an incoming webhook", async () => {
        const state = bot_state(true);
        state.users[31]!.bot_type = 2;
        stub_fetch_routes({
            "/json/bots/31/api_key": () => success_response({api_key: "hook-key"}),
        });
        await render_profile("#user/31", {state});
        tab("manage");
        [...dialog()!.querySelectorAll("button")]
            .find((button) => button.textContent === "Generate URL for an integration")!
            .click();
        await next_task();
        flush();
        expect(confirmation()!.textContent).toContain("Generate URL for an integration");
    });

    it("hides the zuliprc from administrators who do not own the bot", async () => {
        const state = bot_state(true);
        state.users[30] = {...state.users[30]!, bot_owner_id: 8};
        await render_profile("#user/30", {state});
        tab("manage");
        expect(dialog()!.querySelector("button[aria-label='Download zuliprc']")).toBeNull();
    });
});
