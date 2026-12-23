import {flush} from "solid-js";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {close_invite_dialog, is_invite_dialog_open} from "../../../src/invite/invite_state.ts";
import {toggle_card} from "../../../src/popovers/popover_state.ts";
import {UsersSection} from "../../../src/settings/sections/users.tsx";
import type {AppState} from "../../../src/state/types.ts";
import {modal_request, set_modal_request} from "../../../src/user_profile/user_profile_request.ts";
import {make_app_state} from "../../fixtures/app_state.ts";
import {make_user} from "../../fixtures/example_user.ts";
import {json_response, stub_fetch_routes, success_response} from "../../fixtures/fetch.ts";
import {stub_popover_api} from "../../fixtures/popover.ts";
import type {RenderedApp} from "../../fixtures/render_with_app.tsx";
import {render_with_app} from "../../fixtures/render_with_app.tsx";

let rendered: RenderedApp | undefined;

beforeEach(() => {
    HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) {
        this.open = true;
    });
    HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) {
        this.open = false;
    });
    stub_popover_api();
    window.location.hash = "#organization/users";
});

afterEach(() => {
    rendered?.dispose();
    rendered = undefined;
    set_modal_request(undefined);
    vi.unstubAllGlobals();
});

async function settle(): Promise<void> {
    for (let i = 0; i < 3; i += 1) {
        await new Promise((resolve) => {
            setTimeout(resolve, 0);
        });
        flush();
    }
}

function people_state(fields: Partial<AppState> = {}): AppState {
    return make_app_state({
        current_user_id: 11,
        users: {
            8: make_user({
                user_id: 8,
                full_name: "King Hamlet",
                delivery_email: "hamlet@zulip.com",
            }),
            9: make_user({user_id: 9, full_name: "Polonius", role: 600}),
            10: make_user({user_id: 10, full_name: "Old Timer", is_active: false}),
            11: make_user({
                user_id: 11,
                full_name: "Iago",
                role: 200,
                delivery_email: "iago@zulip.com",
            }),
            12: make_user({user_id: 12, full_name: "Desdemona", role: 100}),
            20: make_user({user_id: 20, full_name: "Welcome Bot", is_bot: true}),
        },
        settings_data: {
            realm_users: [
                {user_id: 8, profile_data: {"1": {value: "Rust"}}},
                {user_id: 9},
                {user_id: 11},
                {user_id: 12},
            ],
            realm_non_active_users: [{user_id: 10}],
            custom_profile_fields: [
                {id: 1, type: 1, order: 1, name: "Language", hint: "", field_data: ""},
            ],
        },
        ...fields,
    });
}

function names(container: HTMLElement): string[] {
    return [...container.querySelectorAll(":scope tbody tr .settings-user-pill-name")].map(
        (element) => element.textContent,
    );
}

function row_of(container: HTMLElement, name: string): HTMLElement {
    return [...container.querySelectorAll<HTMLElement>(":scope tbody tr")].find((row) =>
        row.textContent.includes(name),
    )!;
}

function open_menu(container: HTMLElement, name: string): HTMLElement {
    row_of(container, name).querySelector<HTMLButtonElement>(".user-row-menu-button")!.click();
    flush();
    return container.querySelector<HTMLElement>(".user-row-menu")!;
}

function menu_item(menu: HTMLElement, label: string): HTMLButtonElement {
    return [...menu.querySelectorAll<HTMLButtonElement>("[role=menuitem]")].find(
        (item) => item.textContent === label,
    )!;
}

describe("UsersSection", () => {
    it("lists active humans, filters them by role and text, and sorts them", () => {
        rendered = render_with_app(() => <UsersSection />, {state: people_state()});
        const container = rendered.container;
        expect(names(container)).toEqual(["Desdemona", "Iago", "King Hamlet", "Polonius"]);
        expect(container.textContent).toContain("hamlet@zulip.com");
        expect(container.textContent).toContain("Email hidden");
        expect(container.querySelector("[role=tablist]")!.textContent).not.toContain("Imported");

        const role_select = container.querySelector<HTMLSelectElement>(
            "select[aria-label='Filter by role']",
        )!;
        expect(role_select.options[0]!.textContent).toBe("All roles (4)");
        expect([...role_select.options].map((option) => option.value)).toEqual([
            "",
            "100",
            "200",
            "300",
            "400",
            "600",
        ]);
        role_select.value = "600";
        role_select.dispatchEvent(new Event("change", {bubbles: true}));
        flush();
        expect(names(container)).toEqual(["Polonius"]);
        role_select.value = "";
        role_select.dispatchEvent(new Event("change", {bubbles: true}));
        flush();

        const filter = container.querySelector<HTMLInputElement>(".settings-filter-input")!;
        filter.value = "hamlet@";
        filter.dispatchEvent(new Event("input", {bubbles: true}));
        flush();
        expect(names(container)).toEqual(["King Hamlet"]);
        filter.value = "";
        filter.dispatchEvent(new Event("input", {bubbles: true}));
        flush();

        const name_header = container.querySelector<HTMLButtonElement>(
            ".settings-table-sort-button",
        )!;
        name_header.click();
        flush();
        expect(names(container)).toEqual(["Polonius", "King Hamlet", "Iago", "Desdemona"]);
    });

    it("disables deactivating an owner for an administrator", () => {
        rendered = render_with_app(() => <UsersSection />, {state: people_state()});
        const menu = open_menu(rendered.container, "Desdemona");
        const deactivate = menu_item(menu, "Deactivate user");
        expect(deactivate.ariaDisabled).toBe("true");
        expect(deactivate.dataset["tooltip"]).toBe("This user cannot be deactivated.");
        deactivate.click();
        flush();
        expect(rendered.container.querySelector("dialog")).toBeNull();
    });

    it("tells roles and activity, and opens a user's card from anywhere in the row", () => {
        const state = people_state();
        state.has_all_presences = true;
        state.users[8]!.date_joined = new Date(Date.now() - 5 * 60 * 60 * 1000).toISOString();
        rendered = render_with_app(() => <UsersSection />, {state});
        const container = rendered.container;
        const cell = (name: string, column: string): string =>
            row_of(container, name).querySelector(`.user-${column}-column`)!.textContent;
        expect(cell("Iago", "role")).toBe("Administrator");
        expect(cell("Iago", "last-active")).toBe("Active now");
        // Someone never seen counts from when they joined.
        expect(cell("King Hamlet", "last-active")).toBe("5 hours ago");
        expect(row_of(container, "Polonius").querySelector(".user-role-guest")).not.toBeNull();

        const pill = row_of(container, "Polonius").querySelector<HTMLElement>(
            ".settings-user-pill",
        )!;
        expect(pill.ariaExpanded).toBe("false");
        row_of(container, "Polonius").querySelector<HTMLElement>(".user-role-column")!.click();
        flush();
        expect(pill.ariaExpanded).toBe("true");
        toggle_card({kind: "user_card", user_id: 9}, pill);
    });

    it("sorts by email from the names' column", () => {
        rendered = render_with_app(() => <UsersSection />, {state: people_state()});
        const container = rendered.container;
        const button = [
            ...container.querySelectorAll<HTMLButtonElement>(
                ":scope .user-name-column .settings-table-sort-button",
            ),
        ][1]!;
        expect(button.textContent).toBe("Email");
        button.click();
        flush();
        expect(names(container)).toEqual(["King Hamlet", "Iago", "Desdemona", "Polonius"]);
        expect(button.closest("th")!.ariaSort).toBe("ascending");
    });

    it("hides actions from members", () => {
        rendered = render_with_app(() => <UsersSection />, {
            state: people_state({current_user_id: 8}),
        });
        expect(rendered.container.querySelector(".user-row-menu-button")).toBeNull();
        expect(rendered.container.textContent).not.toContain("Actions");
    });

    it("shows deactivated users and reactivates one", async () => {
        window.location.hash = "#organization/users/deactivated";
        const fetch_mock = stub_fetch_routes({
            "/json/users/10/reactivate": () => success_response({}),
        });
        rendered = render_with_app(() => <UsersSection />, {state: people_state()});
        expect(names(rendered.container)).toEqual(["Old Timer"]);
        expect(rendered.container.textContent).not.toContain("Last active");
        const filter =
            rendered.container.querySelector<HTMLInputElement>(".settings-filter-input")!;
        const filter_by = (text: string): void => {
            filter.value = text;
            filter.dispatchEvent(new InputEvent("input", {bubbles: true}));
            flush();
        };
        filter_by("nobody");
        expect(rendered.container.querySelector(".settings-empty-state")!.textContent).toBe(
            "No deactivated users match your filters.",
        );
        filter_by("");
        menu_item(open_menu(rendered.container, "Old Timer"), "Reactivate user").click();
        flush();
        const dialog = rendered.container.querySelector("dialog")!;
        expect(dialog.textContent).toContain("Reactivate Old Timer");
        dialog.querySelector<HTMLButtonElement>("button[type=submit]")!.click();
        await settle();
        expect(fetch_mock).toHaveBeenCalledWith(
            "/json/users/10/reactivate",
            expect.objectContaining({method: "POST"}),
        );
        expect(rendered.container.querySelector("dialog")).toBeNull();
    });

    it("deactivates a user", async () => {
        const fetch_mock = stub_fetch_routes({
            "/json/invites": () => success_response({invites: []}),
            "/json/users/8": () => success_response({}),
        });
        rendered = render_with_app(() => <UsersSection />, {state: people_state()});
        menu_item(open_menu(rendered.container, "King Hamlet"), "Deactivate user").click();
        flush();
        const dialog = rendered.container.querySelector("dialog")!;
        expect(dialog.textContent).toContain(
            "When you deactivate King Hamlet <hamlet@zulip.com>, they will be immediately logged out.",
        );
        // The name in an open dialog follows the server.
        rendered.update((draft) => {
            draft.users[8]!.full_name = "Prince Hamlet";
        });
        expect(dialog.textContent).toContain("When you deactivate Prince Hamlet");
        dialog.querySelector<HTMLButtonElement>("button[type=submit]")!.click();
        await settle();
        expect(fetch_mock).toHaveBeenCalledWith(
            `/json/users/8?actions=${encodeURIComponent("{}")}`,
            expect.objectContaining({method: "DELETE"}),
        );
    });

    it("keeps a user listed whose account changes, until the list opens again", () => {
        rendered = render_with_app(() => <UsersSection />, {state: people_state()});
        const container = rendered.container;
        const role_options = (): string[] =>
            [...container.querySelectorAll<HTMLOptionElement>("option")].map(
                (option) => option.textContent,
            );
        expect(role_options()).toContain("All roles (4)");
        rendered.update((draft) => {
            draft.users[8]!.is_active = false;
        });
        expect(names(container)).toEqual(["Desdemona", "Iago", "King Hamlet", "Polonius"]);
        const row = container.querySelector(".users-row-changed")!;
        expect(row.textContent).toContain("King Hamlet");
        expect(menu_item(open_menu(container, "King Hamlet"), "Reactivate user")).toBeDefined();
        expect(role_options()).toContain("All roles (3)");

        window.location.hash = "#organization/users/deactivated";
        window.dispatchEvent(new HashChangeEvent("hashchange"));
        flush();
        expect(names(container)).toEqual(["King Hamlet", "Old Timer"]);
        rendered.update((draft) => {
            draft.users[8]!.is_active = true;
        });
        expect(names(container)).toEqual(["King Hamlet", "Old Timer"]);

        window.location.hash = "#organization/users/active";
        window.dispatchEvent(new HashChangeEvent("hashchange"));
        flush();
        rendered.update((draft) => {
            draft.users[8]!.is_active = false;
            draft.users[8]!.is_deleted = true;
        });
        expect(names(container)).toEqual(["Desdemona", "Iago", "Polonius"]);
    });

    it("leaves deleted users out of the deactivated ones", () => {
        window.location.hash = "#organization/users/deactivated";
        const state = people_state();
        state.users[10]!.is_deleted = true;
        rendered = render_with_app(() => <UsersSection />, {state});
        expect(names(rendered.container)).toEqual([]);
        const empty_message = (): string | undefined =>
            rendered!.container.querySelector(".settings-empty-state")?.textContent;
        expect(empty_message()).toBe("There are no deactivated users.");
    });

    it("shows the imported tab when stub users exist", () => {
        const state = people_state();
        state.settings_data["realm_users"] = [{user_id: 9, is_imported_stub: true}];
        window.location.hash = "#organization/users/imported";
        rendered = render_with_app(() => <UsersSection />, {state});
        expect(rendered.container.querySelector("[role=tablist]")!.textContent).toContain(
            "Imported",
        );
        expect(names(rendered.container)).toEqual(["Polonius"]);
    });

    it("manages a user in their profile", () => {
        rendered = render_with_app(() => <UsersSection />, {state: people_state()});
        menu_item(open_menu(rendered.container, "King Hamlet"), "Manage user").click();
        flush();
        expect(modal_request()).toEqual({user_id: 8, tab: "manage"});
        expect(window.location.hash).toBe("#organization/users");
    });

    it("sends yourself to your profile settings", () => {
        rendered = render_with_app(() => <UsersSection />, {state: people_state()});
        menu_item(open_menu(rendered.container, "Iago"), "Manage user").click();
        expect(window.location.hash).toBe("#settings/profile");
    });

    it("lists invitations, and revokes one", async () => {
        window.location.hash = "#organization/users/invitations";
        const invites = [
            {
                id: 1,
                invited_by_user_id: 11,
                invited: 1_700_000_000,
                expiry_date: null,
                invited_as: 400,
                is_multiuse: false,
                email: "new@zulip.com",
            },
            {
                id: 2,
                invited_by_user_id: 11,
                invited: 1_700_000_000,
                expiry_date: 1_800_000_000,
                invited_as: 100,
                is_multiuse: true,
                link_url: "http://localhost:9991/join/abc/",
            },
        ];
        const fetch_mock = stub_fetch_routes({
            "/json/invites": () => success_response({invites}),
            "/json/invites/1": () => success_response({}),
        });
        rendered = render_with_app(() => <UsersSection />, {state: people_state()});
        await settle();
        const text = rendered.container.textContent;
        expect(text).toContain("new@zulip.com");
        expect(text).toContain("Invite link");
        expect(text).toContain("Never expires");
        // Links come before emails.
        const first_row = (): string =>
            rendered!.container.querySelector(":scope tbody tr")!.textContent;
        expect(first_row()).toContain("Invite link");
        const revoke_of = (text: string): HTMLButtonElement =>
            [...rendered!.container.querySelectorAll(":scope tbody tr")]
                .find((element) => element.textContent.includes(text))!
                .querySelector<HTMLButtonElement>("[aria-label=Revoke]")!;
        // Only owners manage invitations to become an owner.
        expect(revoke_of("Invite link").disabled).toBe(true);
        revoke_of("new@zulip.com").click();
        flush();
        const dialog = rendered.container.querySelector("dialog")!;
        expect(dialog.textContent).toContain("Revoke invitation to new@zulip.com");
        dialog.querySelector<HTMLButtonElement>("button[type=submit]")!.click();
        await settle();
        expect(fetch_mock).toHaveBeenCalledWith(
            "/json/invites/1",
            expect.objectContaining({method: "DELETE"}),
        );
        expect(rendered.container.textContent).not.toContain("new@zulip.com");

        // An invites_changed event fetches them again.
        rendered.update((draft) => {
            draft.settings_data["invites_changed_count"] = 1;
        });
        await settle();
        expect(fetch_mock.mock.calls.filter(([url]) => url === "/json/invites")).toHaveLength(2);
    });

    it("says that invitations are loading, or why they did not load", async () => {
        window.location.hash = "#organization/users/invitations";
        const answer = Promise.withResolvers<Response>();
        stub_fetch_routes({
            "/json/invites": async () => await answer.promise,
        });
        rendered = render_with_app(() => <UsersSection />, {state: people_state()});
        await settle();
        const {container} = rendered;
        expect(container.querySelector(":scope [role=status].settings-empty-state")).not.toBeNull();
        expect(container.textContent).toContain("Loading…");
        answer.resolve(json_response(500, {}));
        await settle();
        expect(container.textContent).toContain("Error listing invites");
        expect(container.querySelector("table")).toBeNull();
        expect(container.textContent).not.toContain("Loading…");
    });

    it("opens the invite dialog only for those who may invite", async () => {
        window.location.hash = "#organization/users/invitations";
        stub_fetch_routes({"/json/invites": () => success_response({invites: []})});
        const state = people_state();
        state.realm.realm_can_invite_users_group = {direct_members: [11], direct_subgroups: []};
        rendered = render_with_app(() => <UsersSection />, {state});
        await settle();
        const invite_button = (): HTMLButtonElement | null =>
            rendered!.container.querySelector(":scope .settings-list-header .action-button");
        expect(invite_button()!.textContent).toBe("Invite");
        invite_button()!.click();
        flush();
        expect(is_invite_dialog_open()).toBe(true);
        close_invite_dialog();

        // Nobody may invite: the fixture has no system groups.
        rendered.update((draft) => {
            draft.realm.realm_can_invite_users_group = {direct_members: [], direct_subgroups: []};
        });
        expect(invite_button()).toBeNull();
    });

    it("starts from the first row for a new filter or order", async () => {
        rendered = render_with_app(() => <UsersSection />, {state: people_state()});
        const table = rendered.container.querySelector<HTMLElement>(
            ":scope .settings-table-wrapper",
        )!;
        table.scrollTop = 100;
        const filter = rendered.container.querySelector<HTMLInputElement>(
            ":scope .settings-list-header input",
        )!;
        filter.value = "o";
        filter.dispatchEvent(new InputEvent("input", {bubbles: true}));
        await settle();
        expect(table.scrollTop).toBe(0);
        table.scrollTop = 100;
        table.querySelector<HTMLElement>(":scope .settings-table-sort-button")!.click();
        await settle();
        expect(table.scrollTop).toBe(0);
    });

    it("sorts deactivated users by email only if one is visible", () => {
        window.location.hash = "#organization/users/deactivated";
        const sort_buttons = (state: AppState): (string | null)[] => {
            rendered?.dispose();
            rendered = render_with_app(() => <UsersSection />, {state});
            return [
                ...rendered.container.querySelectorAll(":scope .settings-table-sort-button"),
            ].map((button) => button.textContent);
        };
        expect(sort_buttons(people_state())).toEqual(["Name↑", "Role"]);
        const state = people_state();
        state.users[10]!.delivery_email = "old@zulip.com";
        expect(sort_buttons(state)).toEqual(["Name↑", "Email", "Role"]);
    });
});
