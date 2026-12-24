import {flush} from "solid-js";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {remember_channel_settings_tab} from "../../src/channels/channel_settings_pane.tsx";
import {ChannelsOverlay} from "../../src/channels/channels_overlay.tsx";
import type {AppState} from "../../src/state/types.ts";
import {ROLE_MEMBER} from "../../src/user_roles.ts";
import {find_by_name} from "../fixtures/accessible_name.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {stub_dialog_api} from "../fixtures/dialog.ts";
import {make_channel, make_channel_info} from "../fixtures/example_channel.ts";
import {make_channel_folder} from "../fixtures/example_channel_folder.ts";
import {make_system_group, make_user_group} from "../fixtures/example_group.ts";
import {make_user} from "../fixtures/example_user.ts";
import {stub_media_queries} from "../fixtures/media_query.ts";
import {stub_popover_api} from "../fixtures/popover.ts";
import type {RenderedApp} from "../fixtures/render_with_app.tsx";
import {render_with_app} from "../fixtures/render_with_app.tsx";
import {requests_of, stub_fetch_sequence, success} from "../fixtures/server_payloads.ts";
import {
    choose_dropdown_option,
    close_dropdown,
    dropdown_button,
    dropdown_option_names,
    open_dropdown,
} from "../fixtures/settings_dropdown.ts";

let rendered: RenderedApp | undefined;

beforeEach(() => {
    stub_dialog_api();
    stub_popover_api();
});

afterEach(async () => {
    rendered?.dispose();
    rendered = undefined;
    window.location.hash = "";
    vi.unstubAllGlobals();
    await next_task();
});

async function next_task(): Promise<void> {
    await new Promise((resolve) => {
        setTimeout(resolve, 0);
    });
}

async function settle(): Promise<void> {
    for (let round = 0; round < 3; round += 1) {
        await next_task();
        flush();
    }
}

async function go_to(hash: string): Promise<void> {
    window.location.hash = hash;
    await settle();
}

// Iago (11) is an administrator; Hamlet (8) and Othello (12) are
// members.
function admin_state(fields: Partial<AppState> = {}): AppState {
    return make_app_state({
        users: {
            8: make_user({user_id: 8, full_name: "King Hamlet", email: "hamlet@zulip.com"}),
            11: make_user({user_id: 11, full_name: "Iago", email: "iago@zulip.com", role: 200}),
            12: make_user({user_id: 12, full_name: "Othello", email: "othello@zulip.com"}),
        },
        user_groups: {
            ...make_system_group("nobody"),
            ...make_system_group("administrators", {members: [11]}),
            ...make_system_group("members", {members: [8, 11, 12]}),
            ...make_system_group("everyone", {direct_subgroup_ids: [14]}),
        },
        channels: {
            9: make_channel({
                stream_id: 9,
                name: "Denmark",
                color: "#76ce90",
                description: "A country",
                rendered_description: "<p>A country</p>",
                creator_id: 8,
                date_created: 1_699_963_200,
                can_remove_subscribers_group: 11,
                can_send_message_group: 15,
                can_create_topic_group: 15,
            }),
        },
        unsubscribed_channels: {
            11: make_channel_info({stream_id: 11, name: "Scotland"}),
        },
        archived_channels: {
            12: make_channel_info({stream_id: 12, name: "Old", is_archived: true}),
        },
        settings_data: {
            realm_push_notifications_enabled: true,
        },
        ...fields,
    });
}

async function render_pane(hash: string, state = admin_state()): Promise<RenderedApp> {
    window.location.hash = "#feed";
    await next_task();
    rendered = render_with_app(() => <ChannelsOverlay />, {state});
    await go_to(hash);
    return rendered;
}

function pane(container: HTMLElement): HTMLElement {
    return container.querySelector(".channel-settings")!;
}

function tab_labels(container: HTMLElement): {label: string; enabled: boolean}[] {
    return [...pane(container).querySelectorAll(".line-tab")].map((tab) => ({
        label: tab.textContent,
        enabled: tab instanceof HTMLAnchorElement,
    }));
}

function choose_side_tab(container: HTMLElement, label: string): void {
    container.querySelector<HTMLButtonElement>(".channel-side-tab")!.click();
    flush();
    button_with_text(container.querySelector(".view-menu")!, label).click();
    flush();
}

// The button opens the menu, and closes it again.
function open_menu(container: HTMLElement): void {
    pane(container).querySelector<HTMLButtonElement>(".channel-settings-menu-button")!.click();
    flush();
}

function menu_items(): (string | null)[] {
    return [...document.querySelectorAll(".channel-settings-menu .popover-menu-item")].map(
        (item) => item.textContent,
    );
}

function choose_in_menu(container: HTMLElement, item: string): void {
    open_menu(container);
    document.querySelector<HTMLButtonElement>(item)!.click();
    flush();
}

function button_with_text(root: ParentNode, text: string): HTMLButtonElement {
    const found = [...root.querySelectorAll("button")].find(
        (element) => element.textContent === text,
    );
    if (found === undefined) {
        throw new Error(`No button "${text}"`);
    }
    return found;
}

function checkbox_with_label(root: ParentNode, label: string): HTMLInputElement {
    const found = [...root.querySelectorAll(".settings-checkbox")].find((element) =>
        element.querySelector("label")?.textContent.startsWith(label),
    );
    const input = found?.querySelector("input");
    if (input === null || input === undefined) {
        throw new Error(`No checkbox "${label}"`);
    }
    return input;
}

function choose_in_select(select: HTMLSelectElement, value: string): void {
    select.value = value;
    select.dispatchEvent(new Event("change", {bubbles: true}));
    flush();
}

// Where there is no room for the table of permissions.
function role_menu(container: HTMLElement, label: string): HTMLSelectElement {
    return pane(container).querySelector<HTMLSelectElement>(
        `select[aria-label="${CSS.escape(label)}"]`,
    )!;
}

function settings_dialog(): HTMLDialogElement {
    return document.querySelector<HTMLDialogElement>("dialog.settings-dialog")!;
}

function submit_dialog(): void {
    settings_dialog()
        .querySelector("form")!
        .dispatchEvent(new Event("submit", {bubbles: true, cancelable: true}));
}

function key(name: string, options: KeyboardEventInit = {}): void {
    const target = document.activeElement ?? document.body;
    target.dispatchEvent(
        new KeyboardEvent("keydown", {key: name, bubbles: true, cancelable: true, ...options}),
    );
}

describe("ChannelSettingsPane", () => {
    it("says so when there is no such channel", async () => {
        const {container} = await render_pane("#channels/99/Gone/general");
        expect(
            container.querySelector(".channels-overlay-settings-empty-text")?.textContent,
        ).toContain("doesn't exist");
    });

    it("shows the channel's name, buttons and tabs", async () => {
        const {container} = await render_pane("#channels/9/Denmark/general");
        expect(pane(container).querySelector(".channel-settings-title-name")?.textContent).toBe(
            "Denmark",
        );
        expect(
            pane(container).querySelector(".channel-settings-view-button")?.getAttribute("href"),
        ).toBe("#narrow/channel/9-Denmark");
        expect(
            pane(container).querySelector(".channel-settings-subscribe-button")?.textContent,
        ).toBe("Subscribed");
        expect(
            pane(container).querySelector<HTMLElement>(".channel-settings-subscribe-button")
                ?.dataset,
        ).toMatchObject({tooltip: "Unsubscribe from this channel", tooltipHotkey: "Shift S"});
        open_menu(container);
        expect(menu_items()).toEqual(["Edit channel name and description", "Archive channel"]);
        expect(tab_labels(container)).toEqual([
            {label: "Overview", enabled: true},
            {label: "Subscribers 3", enabled: true},
            {label: "Permissions", enabled: true},
            {label: "General", enabled: true},
        ]);
        expect(
            pane(container).querySelector(".line-tab[aria-current='page']")?.getAttribute("href"),
        ).toBe("#channels/9/Denmark/general");
    });

    it("offers to subscribe instead of the user's own settings", async () => {
        const {container, actions, update} = await render_pane("#channels/11/Scotland/personal");
        expect(pane(container).querySelector(".settings-banner")?.textContent).toContain(
            "You are not subscribed",
        );
        expect(pane(container).querySelector(".channel-for-you")).toBeNull();
        button_with_text(pane(container), "Subscribe").click();
        await settle();
        expect(actions.calls).toContainEqual(["subscribe_to_channel", 11]);
        update((draft) => {
            draft.unsubscribed_channels[11]!.invite_only = true;
        });
        expect(pane(container).querySelector(".settings-banner")?.textContent).toContain(
            "You do not have permission to subscribe to this channel.",
        );
        // An unavailable tab shows the overview.
        update((draft) => {
            draft.users[11]!.role = ROLE_MEMBER;
        });
        await go_to("#channels/11/Scotland/subscribers");
        expect(tab_labels(container)[1]).toEqual({label: "Subscribers", enabled: false});
        expect(pane(container).querySelector(".line-tab[aria-current='page']")?.textContent).toBe(
            "Overview",
        );
    });

    it("says who is in the channel, who may do what and who created it", async () => {
        const state = admin_state({
            channel_subscribers: {
                9: {status: "loaded", subscribed: {8: true, 11: true, 12: false}},
            },
        });
        state.channels[9]!.subscriber_count = 2;
        const {container, update} = await render_pane("#channels/9/Denmark/personal", state);
        const names = (): string[] =>
            [...pane(container).querySelectorAll(":scope .channel-people-name")].map(
                (name) => name.textContent,
            );
        // The current user first.
        expect(names()).toEqual(["Iago(you)", "King Hamlet"]);
        const all = pane(container).querySelector<HTMLAnchorElement>(
            ":scope .channel-people .channel-overview-link",
        )!;
        expect(all.getAttribute("href")).toBe("#channels/9/Denmark/subscribers");
        expect(all.textContent).toContain("2 subscribers");
        const permissions = (): string[] =>
            [...pane(container).querySelectorAll(":scope .channel-overview-permission")].map(
                (permission) => permission.textContent,
            );
        expect(permissions()).toContain("PostEveryone including guests");
        update((draft) => {
            draft.channels[9]!.can_send_message_group = 11;
            draft.channel_subscribers[9]!.subscribed[12] = true;
        });
        expect(permissions()).toContain("PostAdministrators");
        expect(names()).toEqual(["Iago(you)", "King Hamlet", "Othello"]);

        expect(pane(container).querySelector(".channel-settings-creation")?.textContent).toBe(
            "Created by King Hamlet on Nov 14, 2023. Channel ID: 9.",
        );
        update((draft) => {
            draft.channels[9]!.creator_id = 11;
        });
        expect(pane(container).querySelector(".channel-settings-creation")?.textContent).toBe(
            "Created by Iago(you) on Nov 14, 2023. Channel ID: 9.",
        );
        all.click();
        await settle();
        expect(pane(container).querySelector(".line-tab[aria-current='page']")?.textContent).toBe(
            "Subscribers 2",
        );
        remember_channel_settings_tab("personal");
    });

    it("shows the description and folder", async () => {
        const state = admin_state({
            channel_folders: {
                1: make_channel_folder({id: 1, name: "Countries", order: 2}),
                2: make_channel_folder({id: 2, name: "Archived", order: 1, is_archived: true}),
            },
        });
        const fetch_mock = stub_fetch_sequence([success()]);
        const {container} = await render_pane("#channels/9/Denmark/general", state);
        expect(pane(container).querySelector(".channel-settings-description")?.textContent).toBe(
            "A country",
        );
        const button = dropdown_button(pane(container), "channel_folder_id");
        open_dropdown(button);
        expect(dropdown_option_names(button)).toEqual(["None", "Countries"]);
        close_dropdown(button);
        choose_dropdown_option(button, "Countries");
        button_with_text(pane(container), "Save changes").click();
        await settle();
        expect(requests_of(fetch_mock)).toEqual([
            {method: "PATCH", path: "/streams/9", params: {folder_id: "1"}},
        ]);
    });

    it("creates a folder and picks it for the channel", async () => {
        const state = admin_state({
            channel_folders: {1: make_channel_folder({id: 1, name: "Countries", order: 1})},
        });
        const fetch_mock = stub_fetch_sequence([success({channel_folder_id: 7}), success()]);
        const {container} = await render_pane("#channels/9/Denmark/general", state);
        button_with_text(pane(container), "Create new folder").click();
        flush();
        const name = settings_dialog().querySelector<HTMLInputElement>("input")!;
        name.value = "Islands";
        name.dispatchEvent(new Event("input", {bubbles: true}));
        flush();
        submit_dialog();
        await settle();
        expect(settings_dialog()).toBeNull();
        button_with_text(pane(container), "Save changes").click();
        await settle();
        expect(requests_of(fetch_mock)).toEqual([
            {
                method: "POST",
                path: "/channel_folders/create",
                params: {name: "Islands", description: ""},
            },
            {method: "PATCH", path: "/streams/9", params: {folder_id: "7"}},
        ]);
    });

    it("sets whether new subscribers get mobile notifications", async () => {
        const fetch_mock = stub_fetch_sequence([success()]);
        const state = admin_state();
        state.realm.zulip_feature_level = 507;
        state.settings_data["realm_push_notifications_enabled"] = false;
        const {container, update} = await render_pane("#channels/9/Denmark/general", state);
        const checkbox = (): HTMLInputElement | undefined =>
            [...pane(container).querySelectorAll<HTMLElement>(".settings-checkbox")]
                .find((element) =>
                    element.textContent.includes("Mobile push notifications enabled by default"),
                )
                ?.querySelector("input") ?? undefined;
        expect(checkbox()!.disabled).toBe(true);
        update((draft) => {
            draft.settings_data["realm_push_notifications_enabled"] = true;
        });
        expect(checkbox()!.disabled).toBe(false);
        checkbox()!.click();
        flush();
        button_with_text(pane(container), "Save changes").click();
        await settle();
        expect(requests_of(fetch_mock)).toEqual([
            {
                method: "PATCH",
                path: "/streams/9",
                params: {default_push_notifications: "true"},
            },
        ]);
        update((draft) => {
            draft.realm.zulip_feature_level = 506;
        });
        expect(checkbox()).toBeUndefined();
    });

    it("sets the channel's default language for code blocks", async () => {
        const fetch_mock = stub_fetch_sequence([success()]);
        const state = admin_state();
        state.realm.zulip_feature_level = 530;
        state.channels[9]!.default_code_block_language = "rust";
        const {container, update} = await render_pane("#channels/9/Denmark/general", state);
        const button = dropdown_button(pane(container), "channel_default_code_block_language");
        expect(button.textContent).toBe("rust");
        choose_dropdown_option(button, "python");
        button_with_text(pane(container), "Save changes").click();
        await settle();
        expect(requests_of(fetch_mock)).toEqual([
            {
                method: "PATCH",
                path: "/streams/9",
                params: {default_code_block_language: "python"},
            },
        ]);
        update((draft) => {
            draft.realm.zulip_feature_level = 529;
        });
        expect(pane(container).querySelector("#channel_default_code_block_language")).toBeNull();
    });

    // Two folders, with Denmark in the first.
    function folders_state(): AppState {
        const state = admin_state({
            channel_folders: {
                1: make_channel_folder({id: 1, name: "Countries", order: 1}),
                2: make_channel_folder({id: 2, name: "Plays", order: 2}),
            },
        });
        state.channels[9]!.folder_id = 1;
        return state;
    }

    function folder_action(container: HTMLElement, name: string, label: string): HTMLElement {
        const dropdown = open_dropdown(dropdown_button(pane(container), "channel_folder_id"));
        const option = [
            ...dropdown.querySelectorAll<HTMLElement>(".settings-dropdown-option"),
        ].find((element) => element.textContent === name)!;
        return option.querySelector<HTMLElement>(
            `:scope button[aria-label="${CSS.escape(label)}"]`,
        )!;
    }

    it("manages and deletes folders from the list, without choosing them", async () => {
        const fetch_mock = stub_fetch_sequence([success()]);
        const {container} = await render_pane("#channels/9/Denmark/general", folders_state());
        const button = dropdown_button(pane(container), "channel_folder_id");
        choose_dropdown_option(button, "Plays");
        expect(button.textContent).toBe("Plays");

        folder_action(container, "Countries", "Manage folder").click();
        flush();
        expect(button.getAttribute("aria-expanded")).toBe("false");
        expect(settings_dialog().textContent).toContain("Manage channel folder");
        expect(settings_dialog().querySelector<HTMLInputElement>("input")!.value).toBe("Countries");
        button_with_text(settings_dialog(), "Cancel").click();
        flush();
        expect(button.textContent).toBe("Plays");

        // The channel's own folder stays instead of the deleted one.
        folder_action(container, "Plays", "Delete folder").click();
        flush();
        expect(settings_dialog().textContent).toContain("Delete channel folder?");
        submit_dialog();
        await settle();
        expect(settings_dialog()).toBeNull();
        expect(requests_of(fetch_mock)).toEqual([
            {method: "PATCH", path: "/channel_folders/2", params: {is_archived: "true"}},
        ]);
        expect(button.textContent).toBe("Countries");
    });

    it("previews folders for users who cannot manage them", async () => {
        const state = folders_state();
        state.users[11]!.role = 400;
        state.channels[9]!.can_administer_channel_group = {
            direct_members: [11],
            direct_subgroups: [],
        };
        const {container} = await render_pane("#channels/9/Denmark/general", state);
        const preview = folder_action(container, "Plays", "Preview folder");
        expect(preview.closest("li")!.querySelectorAll("button")).toHaveLength(1);
        preview.click();
        flush();
        expect(settings_dialog().textContent).toContain("Channel folder details");
    });

    it("offers to create folders only to administrators", async () => {
        const state = admin_state({
            channel_folders: {1: make_channel_folder({id: 1, name: "Countries", order: 1})},
        });
        state.current_user_id = 8;
        const {container} = await render_pane("#channels/9/Denmark/general", state);
        expect(pane(container).querySelector("#channel_folder_id")).not.toBeNull();
        expect(
            [...pane(container).querySelectorAll("button")].some(
                (element) => element.textContent === "Create new folder",
            ),
        ).toBe(false);
    });

    it("tells other users when there are no folders", async () => {
        const state = admin_state();
        state.current_user_id = 8;
        const {container} = await render_pane("#channels/9/Denmark/general", state);
        expect(pane(container).querySelector("#channel_folder_id")).toBeNull();
        expect(pane(container).querySelector(".channel-settings-no-folders")?.textContent).toBe(
            "There are no channel folders configured in this organization. ",
        );
    });

    it("generates the channel's email address", async () => {
        const state = admin_state();
        state.users[30] = make_user({
            user_id: 30,
            full_name: "Iago's bot",
            is_bot: true,
            bot_owner_id: 11,
        });
        state.user_groups[14]!.members.push(30);
        const fetch_mock = stub_fetch_sequence([
            success({email: "denmark.abc@zulip.test"}),
            success({email: "denmark.def@zulip.test"}),
        ]);
        const {container} = await render_pane("#channels/9/Denmark/general", state);
        button_with_text(pane(container), "Generate email address").click();
        await settle();
        const address = (): string | undefined =>
            settings_dialog().querySelector(".copy-field-text")?.textContent;
        expect(address()).toBe("denmark.abc.show-sender@zulip.test");
        checkbox_with_label(settings_dialog(), "Email footers").click();
        flush();
        expect(address()).toBe("denmark.abc.show-sender.include-footer@zulip.test");

        const sender = settings_dialog().querySelector("select")!;
        expect([...sender.options].map((option) => option.textContent)).toEqual([
            "Email Gateway bot",
            "You",
            "Iago's bot",
        ]);
        sender.value = "30";
        sender.dispatchEvent(new Event("change", {bubbles: true}));
        flush();
        expect(address()).toBeUndefined();
        submit_dialog();
        await settle();
        expect(address()).toBe("denmark.def.show-sender.include-footer@zulip.test");
        expect(requests_of(fetch_mock)).toEqual([
            {method: "GET", path: "/streams/9/email_address", params: {}},
            {method: "GET", path: "/streams/9/email_address", params: {sender_id: "30"}},
        ]);
    });

    it.each(["general", "permissions"])("tells who may edit the %s settings", async (tab) => {
        const state = admin_state();
        const {container} = await render_pane(`#channels/9/Denmark/${tab}`, state);
        const tip = "Only channel administrators can edit these settings.";
        expect(pane(container).textContent).not.toContain(tip);
        rendered!.update((draft) => {
            draft.users[11]!.role = 400;
            draft.user_groups[11]!.members = [];
        });
        expect(pane(container).textContent).toContain(tip);
    });

    it("offers the email address only to users who may post", async () => {
        const state = admin_state();
        state.channels[9]!.can_send_message_group = 11;
        state.current_user_id = 8;
        const {container} = await render_pane("#channels/9/Denmark/general", state);
        expect(
            [...pane(container).querySelectorAll("button")].some(
                (element) => element.textContent === "Generate email address",
            ),
        ).toBe(false);
    });

    it("edits the name and description", async () => {
        const fetch_mock = stub_fetch_sequence([success()]);
        const {container} = await render_pane("#channels/9/Denmark/general");
        choose_in_menu(container, ".channel-settings-edit-button");
        flush();
        const name = settings_dialog().querySelector<HTMLInputElement>("#change_stream_name")!;
        name.value = "Danmark";
        name.dispatchEvent(new Event("input", {bubbles: true}));
        flush();
        submit_dialog();
        await settle();
        expect(requests_of(fetch_mock)).toEqual([
            {method: "PATCH", path: "/streams/9", params: {new_name: "Danmark"}},
        ]);
        expect(settings_dialog()).toBeNull();
    });

    it("starts at the field the user chose to edit", async () => {
        const {container} = await render_pane("#channels/9/Denmark/general");
        button_with_text(pane(container), "Edit").click();
        flush();
        expect(document.activeElement?.id).toBe("change_stream_description");
        button_with_text(settings_dialog(), "Cancel").click();
        flush();
        choose_in_menu(container, ".channel-settings-edit-button");
        flush();
        expect(document.activeElement?.id).toBe("change_stream_name");
    });

    it("links to the channel that has the name, and renames an archived one", async () => {
        const taken: [number, unknown] = [
            400,
            {result: "error", msg: "Channel exists", code: "CHANNEL_ALREADY_EXISTS"},
        ];
        const fetch_mock = stub_fetch_sequence([taken, taken, success()]);
        const {container} = await render_pane("#channels/9/Denmark/general");
        const type_name = (value: string): void => {
            const name = settings_dialog().querySelector<HTMLInputElement>("#change_stream_name")!;
            name.value = value;
            name.dispatchEvent(new Event("input", {bubbles: true}));
            flush();
        };
        const error = (): Element | null =>
            settings_dialog().querySelector(".settings-field-error");

        choose_in_menu(container, ".channel-settings-edit-button");
        flush();
        type_name("scotland");
        submit_dialog();
        await settle();
        expect(error()?.textContent).toBe("A channel with this name already exists.");
        expect(error()?.querySelector("a")?.getAttribute("href")).toBe(
            "#channels/11/Scotland/general",
        );
        expect(settings_dialog().textContent).not.toContain("Channel exists");

        type_name("old");
        submit_dialog();
        await settle();
        expect(error()?.textContent).toBe(
            "An archived channel with this name already exists. Rename it",
        );
        button_with_text(settings_dialog(), "Rename it").click();
        flush();
        expect(settings_dialog().textContent).toContain("Edit #Old (archived)");
        type_name("Older");
        submit_dialog();
        await settle();
        expect(requests_of(fetch_mock).at(-1)).toEqual({
            method: "PATCH",
            path: "/streams/12",
            params: {new_name: "Older"},
        });
        expect(settings_dialog()).toBeNull();
    });

    it("archives and unarchives after asking", async () => {
        const fetch_mock = stub_fetch_sequence([success(), success()]);
        const state = admin_state();
        state.settings_data["realm_new_stream_announcements_stream_id"] = 9;
        const {container} = await render_pane("#channels/9/Denmark/general", state);
        choose_in_menu(container, ".channel-settings-archive-button");
        flush();
        expect(settings_dialog().textContent).toContain("New channel announcements");
        submit_dialog();
        await settle();

        await go_to("#channels/12/Old/general");
        open_menu(container);
        expect(menu_items()).not.toContain("Archive channel");
        open_menu(container);
        // The menu's action is also at the end of the page.
        button_with_text(pane(container), "Unarchive").click();
        flush();
        submit_dialog();
        await settle();
        expect(requests_of(fetch_mock)).toEqual([
            {method: "DELETE", path: "/streams/9", params: {}},
            {method: "PATCH", path: "/streams/12", params: {is_archived: "false"}},
        ]);
    });

    it("changes personal settings and resets notifications", async () => {
        const state = admin_state();
        state.user_settings.enable_stream_desktop_notifications = true;
        state.user_settings.wildcard_mentions_notify = false;
        const {container, actions, update} = await render_pane(
            "#channels/9/Denmark/personal",
            state,
        );
        checkbox_with_label(pane(container), "Pin channel to top").click();
        find_by_name(pane(container), "Change color").click();
        flush();
        pane(container)
            .querySelector<HTMLButtonElement>('.channel-color-tile[data-tooltip="#e4523d"]')!
            .click();
        // The desktop setting follows the global one.
        const desktop = checkbox_with_label(pane(container), "Visual desktop notifications");
        expect(desktop.checked).toBe(true);
        desktop.click();
        await settle();
        expect(actions.calls.filter(([name]) => name === "set_subscription_properties")).toEqual([
            ["set_subscription_properties", 9, [{property: "pin_to_top", value: true}]],
            ["set_subscription_properties", 9, [{property: "color", value: "#e4523d"}]],
            ["set_subscription_properties", 9, [{property: "desktop_notifications", value: false}]],
        ]);
        // Nothing to go back to yet.
        expect(pane(container).textContent).not.toContain("Reset to default notifications");
        update((draft) => {
            draft.channels[9]!.desktop_notifications = false;
        });

        button_with_text(pane(container), "Reset to default notifications").click();
        await settle();
        expect(actions.calls.at(-1)).toEqual([
            "set_subscription_properties",
            9,
            [
                {property: "is_muted", value: false},
                {property: "desktop_notifications", value: true},
                {property: "audible_notifications", value: false},
                {property: "push_notifications", value: false},
                {property: "email_notifications", value: false},
                {property: "wildcard_mentions_notify", value: false},
            ],
        ]);
    });

    it("notifies of every message, of mentions, or of nothing", async () => {
        const state = admin_state();
        state.user_settings.enable_stream_desktop_notifications = true;
        const {container, actions, update} = await render_pane(
            "#channels/9/Denmark/personal",
            state,
        );
        const choice = (label: string): HTMLInputElement =>
            [
                ...pane(container).querySelectorAll<HTMLElement>(
                    ":scope .channel-notify-choices label",
                ),
            ]
                .find((element) => element.textContent === label)!
                .querySelector("input")!;
        const ways = (): number =>
            pane(container).querySelectorAll(":scope .channel-notify-way").length;
        expect(choice("Every message").checked).toBe(true);
        expect(ways()).toBe(4);
        choice("Mentions").click();
        await settle();
        expect(actions.calls.at(-1)).toEqual([
            "set_subscription_properties",
            9,
            [
                {property: "is_muted", value: false},
                {property: "desktop_notifications", value: false},
            ],
        ]);
        update((draft) => {
            draft.channels[9]!.desktop_notifications = false;
        });
        expect(choice("Mentions").checked).toBe(true);
        expect(ways()).toBe(0);
        update((draft) => {
            draft.channels[9]!.is_muted = true;
        });
        expect(choice("Muted").checked).toBe(true);
        expect(pane(container).textContent).toContain("Topics that you unmute");
        expect(ways()).toBe(4);
    });

    it("lists, adds and removes subscribers", async () => {
        const fetch_mock = stub_fetch_sequence([
            success({subscribed: {"12": ["Denmark"]}, already_subscribed: {}}),
            success(),
        ]);
        const state = admin_state({
            channel_subscribers: {9: {status: "loaded", subscribed: {8: true, 11: true}}},
        });
        const {container, actions} = await render_pane("#channels/9/Denmark/subscribers", state);
        expect(actions.calls).toContainEqual(["load_channel_subscribers", 9]);
        const names = (): string[] =>
            [...pane(container).querySelectorAll(".member-table-name")].map(
                (row) => row.textContent,
            );
        // The current user first.
        expect(names()).toEqual(["Iago(you)", "King Hamlet"]);

        const input = pane(container).querySelector<HTMLInputElement>(".member-pill-input")!;
        input.focus();
        input.value = "Othello";
        input.dispatchEvent(new Event("input", {bubbles: true}));
        flush();
        input.dispatchEvent(
            new KeyboardEvent("keydown", {key: "Enter", bubbles: true, cancelable: true}),
        );
        flush();
        button_with_text(pane(container), "Add").click();
        await settle();
        expect(pane(container).querySelector(".settings-banner")?.textContent).toBe(
            "Subscribed: Othello.",
        );

        find_by_name(pane(container), "Unsubscribe King Hamlet").click();
        await settle();
        const requests = requests_of(fetch_mock);
        expect(requests.map(({method, path}) => [method, path])).toEqual([
            ["POST", "/users/me/subscriptions"],
            ["DELETE", "/users/me/subscriptions"],
        ]);
        expect(requests[0]?.params).toMatchObject({
            subscriptions: JSON.stringify([{name: "Denmark"}]),
            principals: "[12]",
            send_new_subscription_messages: "true",
        });
        expect(requests[1]?.params).toEqual({
            subscriptions: '["Denmark"]',
            principals: "[8]",
        });

        // Peer events keep the list current.
        rendered!.update((draft) => {
            draft.channel_subscribers[9]!.subscribed[12] = true;
        });
        expect(names()).toContain("Othello");
    });

    it("does not notify more new subscribers than the server allows", async () => {
        const fetch_mock = stub_fetch_sequence([
            success({subscribed: {"12": ["Denmark"]}, already_subscribed: {}}),
        ]);
        const state = admin_state({
            channel_subscribers: {9: {status: "loaded", subscribed: {8: true, 11: true}}},
        });
        state.settings_data["max_bulk_subscription_messages"] = 0;
        const {container} = await render_pane("#channels/9/Denmark/subscribers", state);
        const checkbox = pane(container).querySelector<HTMLInputElement>(
            ".settings-checkbox-input",
        )!;
        expect(checkbox.checked).toBe(true);
        expect(checkbox.disabled).toBe(false);
        const input = pane(container).querySelector<HTMLInputElement>(".member-pill-input")!;
        input.focus();
        input.value = "Othello";
        input.dispatchEvent(new Event("input", {bubbles: true}));
        flush();
        input.dispatchEvent(
            new KeyboardEvent("keydown", {key: "Enter", bubbles: true, cancelable: true}),
        );
        flush();
        expect(checkbox.checked).toBe(false);
        expect(checkbox.disabled).toBe(true);
        expect(checkbox.closest<HTMLElement>(".settings-checkbox")!.dataset["tooltip"]).toBe(
            "Notification message cannot be sent when subscribing more than 0 users.",
        );
        button_with_text(pane(container), "Add").click();
        await settle();
        expect(requests_of(fetch_mock)[0]?.params).toMatchObject({
            principals: "[12]",
            send_new_subscription_messages: "false",
        });
    });

    it("disables adding subscribers for users who may not", async () => {
        const state = admin_state({
            channel_subscribers: {9: {status: "loaded", subscribed: {8: true}}},
        });
        state.realm.realm_can_add_subscribers_group = 11;
        state.channels[9]!.can_add_subscribers_group = 9;
        state.current_user_id = 12;
        const {container} = await render_pane("#channels/9/Denmark/subscribers", state);
        const form = (): HTMLElement | null =>
            pane(container).querySelector(".channel-settings-add-subscribers");
        expect(form()?.dataset["tooltip"]).toBe(
            "You do not have permission to add other users to channels in this organization.",
        );
        expect(form()?.querySelector("input")?.disabled).toBe(true);
        expect(button_with_text(pane(container), "Add").disabled).toBe(true);

        rendered!.update((draft) => {
            draft.users[12]!.is_guest = true;
        });
        expect(form()).toBeNull();
    });

    it("tells which subscribers' emails the user may not see", async () => {
        const state = admin_state({
            channel_subscribers: {9: {status: "loaded", subscribed: {8: true, 11: true}}},
        });
        state.users[8]!.delivery_email = null;
        state.users[11]!.delivery_email = "iago@zulip.com";
        const {container} = await render_pane("#channels/9/Denmark/subscribers", state);
        expect(
            [...pane(container).querySelectorAll("td.member-table-email")].map(
                (cell) => cell.textContent,
            ),
        ).toEqual(["iago@zulip.com", "(hidden)"]);
    });

    it.each([
        {subscribed: [], already: [8], text: ["All users were already subscribed."]},
        {
            subscribed: [12],
            already: [8],
            text: ["Subscribed: Othello.", "Already subscribed: King Hamlet."],
        },
        {
            subscribed: [12, 13, 14, 15, 16],
            already: [8],
            text: ["Subscribed: 5 users.", "Already subscribed: 1 user."],
        },
    ])("tells who was subscribed: $text", async ({subscribed, already, text}) => {
        const by_id = (user_ids: number[]): Record<string, string[]> =>
            Object.fromEntries(user_ids.map((user_id) => [String(user_id), ["Denmark"]]));
        stub_fetch_sequence([
            success({subscribed: by_id(subscribed), already_subscribed: by_id(already)}),
        ]);
        const state = admin_state({
            channel_subscribers: {9: {status: "loaded", subscribed: {11: true}}},
        });
        const {container} = await render_pane("#channels/9/Denmark/subscribers", state);
        const input = pane(container).querySelector<HTMLInputElement>(".member-pill-input")!;
        input.focus();
        input.value = "Othello";
        input.dispatchEvent(new Event("input", {bubbles: true}));
        flush();
        input.dispatchEvent(
            new KeyboardEvent("keydown", {key: "Enter", bubbles: true, cancelable: true}),
        );
        flush();
        button_with_text(pane(container), "Add").click();
        await settle();
        expect(
            [...pane(container).querySelectorAll(":scope .settings-banner p")].map(
                (line) => line.textContent,
            ),
        ).toEqual(text);
    });

    it("asks the server nothing for a pill that holds only the user", async () => {
        const fetch_mock = stub_fetch_sequence([]);
        const state = admin_state({
            channel_subscribers: {9: {status: "loaded", subscribed: {11: true}}},
        });
        state.user_groups[20] = make_user_group({id: 20, name: "lone wolves", members: [11]});
        const {container} = await render_pane("#channels/9/Denmark/subscribers", state);
        const input = pane(container).querySelector<HTMLInputElement>(".member-pill-input")!;
        input.focus();
        input.value = "lone wolves";
        input.dispatchEvent(new Event("input", {bubbles: true}));
        flush();
        input.dispatchEvent(
            new KeyboardEvent("keydown", {key: "Enter", bubbles: true, cancelable: true}),
        );
        flush();
        expect(pane(container).querySelectorAll(".pill")).toHaveLength(1);
        button_with_text(pane(container), "Add").click();
        await settle();
        expect(pane(container).querySelector(".settings-banner")?.textContent).toBe(
            "All users were already subscribed.",
        );
        expect(pane(container).querySelectorAll(".pill")).toHaveLength(0);
        expect(fetch_mock).not.toHaveBeenCalled();
    });

    it("asks before unsubscribing a private channel's last subscriber", async () => {
        const fetch_mock = stub_fetch_sequence([success({})]);
        const state = admin_state({
            channel_subscribers: {11: {status: "loaded", subscribed: {8: true}}},
        });
        state.unsubscribed_channels[11] = make_channel_info({
            stream_id: 11,
            name: "Scotland",
            invite_only: true,
            subscriber_count: 1,
            can_subscribe_group: 9,
            can_add_subscribers_group: 9,
        });
        const {container} = await render_pane("#channels/11/Scotland/subscribers", state);
        find_by_name(pane(container), "Unsubscribe King Hamlet").click();
        await settle();
        const dialog = container.querySelector(".settings-dialog")!;
        expect(dialog.querySelector(".dialog-title")?.textContent).toBe(
            "Unsubscribe King Hamlet from #Scotland?",
        );
        expect(dialog.querySelector(".dialog-body")?.textContent).toBe(
            "Your organization will lose access to content in this channel, and nobody will be able to subscribe to it in the future.",
        );
        expect(requests_of(fetch_mock)).toEqual([]);
        button_with_text(dialog, "Unsubscribe").click();
        await settle();
        expect(requests_of(fetch_mock)).toEqual([
            {
                method: "DELETE",
                path: "/users/me/subscriptions",
                params: {subscriptions: '["Scotland"]', principals: "[8]"},
            },
        ]);
        expect(container.querySelector(".settings-dialog")).toBeNull();
    });

    it("adds the subscribers of a #channel", async () => {
        const fetch_mock = stub_fetch_sequence([
            success({subscribed: {"12": ["Denmark"]}, already_subscribed: {"8": ["Denmark"]}}),
        ]);
        const state = admin_state({
            channel_subscribers: {
                9: {status: "loaded", subscribed: {8: true, 11: true}},
                10: {status: "loaded", subscribed: {8: true, 12: true, 13: false}},
            },
        });
        state.channels[10] = make_channel({stream_id: 10, name: "Verona"});
        state.channels[14] = make_channel({stream_id: 14, name: "Venice"});
        state.users[15] = make_user({user_id: 15, full_name: "Yorick", is_active: false});
        state.channel_subscribers[10]!.subscribed[15] = true;
        const {container, actions} = await render_pane("#channels/9/Denmark/subscribers", state);
        const input = pane(container).querySelector<HTMLInputElement>(".member-pill-input")!;
        const type = (text: string): void => {
            input.focus();
            input.value = text;
            input.dispatchEvent(new Event("input", {bubbles: true}));
            flush();
        };
        const enter = (): void => {
            input.dispatchEvent(
                new KeyboardEvent("keydown", {key: "Enter", bubbles: true, cancelable: true}),
            );
            flush();
        };
        type("#ve");
        expect(
            [...pane(container).querySelectorAll(".typeahead-item-primary")].map(
                (item) => item.textContent,
            ),
        ).toEqual(["Venice", "Verona"]);
        type("#vero");
        enter();
        expect(pane(container).querySelector(".pill-name")?.textContent).toBe("Verona");
        // A second Enter adds what is chosen.
        enter();
        await settle();
        expect(actions.calls).toContainEqual(["load_channel_subscribers", 10]);
        expect(requests_of(fetch_mock)[0]?.params).toMatchObject({principals: "[8,12]"});
        // Users who are deactivated cannot be subscribed.
        expect(
            [...pane(container).querySelectorAll(":scope .settings-banner p")].map(
                (line) => line.textContent,
            ),
        ).toEqual([
            "Subscribed: Othello.",
            "Already subscribed: King Hamlet.",
            "Ignored deactivated users: Yorick.",
        ]);

        // A channel whose subscribers could not be fetched is named.
        type("#veni");
        enter();
        button_with_text(pane(container), "Add").click();
        await settle();
        expect(pane(container).querySelector(".settings-banner")?.textContent).toBe(
            "Failed to fetch subscribers of #Venice. Remove the channel and try again.",
        );
        expect(requests_of(fetch_mock)).toHaveLength(1);
    });

    it("lets Tab leave the field to add subscribers", async () => {
        const {container} = await render_pane("#channels/9/Denmark/subscribers");
        const input = container.querySelector<HTMLInputElement>(":scope .member-pill-input")!;
        input.focus();
        input.click();
        flush();
        expect(container.querySelector("[role='option']")).not.toBeNull();
        const press_tab = (): boolean => {
            const event = new KeyboardEvent("keydown", {
                key: "Tab",
                bubbles: true,
                cancelable: true,
            });
            input.dispatchEvent(event);
            flush();
            return event.defaultPrevented;
        };
        expect(press_tab()).toBe(false);
        expect(container.querySelector(".pill")).toBeNull();

        // Once a name is typed, Tab picks the suggestion.
        input.value = "Othello";
        input.dispatchEvent(new InputEvent("input", {bubbles: true}));
        flush();
        expect(press_tab()).toBe(true);
        expect(container.querySelectorAll(".pill")).toHaveLength(1);
    });

    it("keeps unsaved changes to the history and to who starts topics apart", async () => {
        const state = admin_state();
        state.realm.zulip_feature_level = 441;
        state.channels[9] = {...state.channels[9]!, invite_only: true};
        const {container} = await render_pane("#channels/9/Denmark/permissions", state);
        const history = checkbox_with_label(pane(container), "Subscribers can view messages");
        const topics = role_menu(container, "Who can start new topics");
        expect([history.disabled, topics.disabled]).toEqual([false, false]);
        history.click();
        flush();
        expect(topics.disabled).toBe(true);
        history.click();
        flush();
        choose_in_select(topics, "role:administrators");
        expect(history.disabled).toBe(true);
    });

    it("keeps unsaved changes between its tabs, but not for another channel", async () => {
        const state = admin_state();
        state.channels[10] = make_channel({stream_id: 10, name: "Verona"});
        const {container} = await render_pane("#channels/9/Denmark/permissions", state);
        const privacy = (): HTMLSelectElement =>
            pane(container).querySelector<HTMLSelectElement>("#id_channel_privacy")!;
        const saved = privacy().value;
        privacy().value = "private";
        privacy().dispatchEvent(new Event("change", {bubbles: true}));
        await go_to("#channels/9/Denmark/general");
        expect(pane(container).querySelector("#id_channel_privacy")).toBeNull();
        await go_to("#channels/9/Denmark/permissions");
        expect(privacy().value).toBe("private");
        expect(pane(container).textContent).toContain("Save changes");
        await go_to("#channels/10/Verona/permissions");
        expect(privacy().value).toBe(saved);
        await go_to("#channels/9/Denmark/permissions");
        expect(privacy().value).toBe(saved);
        expect(pane(container).textContent).not.toContain("Save changes");
    });

    it("asks before making a private channel public", async () => {
        const fetch_mock = stub_fetch_sequence([success()]);
        const state = admin_state();
        state.channels[9]!.invite_only = true;
        const {container} = await render_pane("#channels/9/Denmark/permissions", state);
        const privacy = pane(container).querySelector<HTMLSelectElement>("#id_channel_privacy")!;
        privacy.value = "public";
        privacy.dispatchEvent(new Event("change", {bubbles: true}));
        flush();
        button_with_text(pane(container), "Save changes").click();
        flush();
        expect(settings_dialog().textContent).toContain("entire message history accessible");
        expect(requests_of(fetch_mock)).toEqual([]);
        submit_dialog();
        await settle();
        expect(requests_of(fetch_mock)).toHaveLength(1);
        expect(pane(container).textContent).not.toContain("Save changes");
    });

    it("saves all permission changes at once", async () => {
        const fetch_mock = stub_fetch_sequence([success()]);
        const {container} = await render_pane("#channels/9/Denmark/permissions");
        const privacy = pane(container).querySelector<HTMLSelectElement>("#id_channel_privacy")!;
        choose_in_select(privacy, "private");
        // Private channels cannot be default channels.
        const default_channel = checkbox_with_label(pane(container), "Default channel");
        expect(default_channel.disabled).toBe(true);
        expect(default_channel.closest<HTMLElement>("[data-tooltip]")!.dataset["tooltip"]).toBe(
            "Private channels cannot be default channels for new users.",
        );
        const posting = role_menu(container, "Who can post to this channel");
        expect(posting.value).toBe("role:everyone");
        choose_in_select(posting, "");
        expect(posting.selectedOptions[0]!.textContent).toBe("Nobody");
        button_with_text(pane(container), "Save changes").click();
        await settle();
        expect(requests_of(fetch_mock)).toEqual([
            {
                method: "PATCH",
                path: "/streams/9",
                params: {
                    is_private: "true",
                    is_web_public: "false",
                    history_public_to_subscribers: "true",
                    can_send_message_group: JSON.stringify({new: 9, old: 15}),
                },
            },
        ]);
    });

    it("shows who may do what as a table where there is room", async () => {
        stub_media_queries(1400);
        const {container} = await render_pane("#channels/9/Denmark/permissions");
        const columns = [...container.querySelectorAll(":scope thead th")].map(
            (cell) => cell.textContent,
        );
        expect(columns).toEqual([
            "Guests",
            "Members",
            "Moderators",
            "Admins",
            "Owners",
            "Groups and people",
        ]);
        const choice = (label: string): HTMLInputElement =>
            container.querySelector<HTMLInputElement>(`input[aria-label="${CSS.escape(label)}"]`)!;
        // The setting does not allow guests.
        expect(choice("Subscribe: Everyone").disabled).toBe(true);
        const admins = choice("Unsubscribe others: Admins and up");
        expect(admins.checked).toBe(true);
        const members = choice("Unsubscribe others: Members and up");
        members.click();
        flush();
        expect([admins.checked, members.checked]).toEqual([false, true]);
        expect(members.isConnected).toBe(true);
        // The chosen role again takes the permission from all.
        members.click();
        flush();
        expect(members.checked).toBe(false);
        // So does Space, for which browsers send no click.
        members.click();
        flush();
        const space = new KeyboardEvent("keyup", {key: " ", bubbles: true, cancelable: true});
        members.dispatchEvent(space);
        flush();
        expect([members.checked, space.defaultPrevented]).toEqual([false, true]);
        button_with_text(pane(container), "Discard").click();
        flush();
        expect(admins.checked).toBe(true);
    });

    it("adds and removes people beside the roles", async () => {
        const {container} = await render_pane("#channels/9/Denmark/permissions");
        const holders = (): HTMLButtonElement =>
            container.querySelector<HTMLButtonElement>('button[aria-label^="Unsubscribe others"]')!;
        expect(holders().ariaLabel).toBe("Unsubscribe others: add groups or people");
        holders().click();
        flush();
        const input = document.querySelector<HTMLInputElement>("#id_can_remove_subscribers_group")!;
        input.focus();
        input.value = "Oth";
        input.dispatchEvent(new Event("input", {bubbles: true}));
        flush();
        key("Enter");
        flush();
        // The popover stays, to add more.
        expect(input.isConnected).toBe(true);
        expect(holders().textContent).toBe("Othello");
        expect(holders().ariaLabel).toBe("Unsubscribe others: change groups and people");
        expect(role_menu(container, "Who can unsubscribe anyone from this channel").value).toBe(
            "role:administrators",
        );
        key("Escape");
        flush();
        expect(input.isConnected).toBe(false);
        expect(pane(container).textContent).toContain("Save changes");
    });

    it("tells what one person may do", async () => {
        const {container} = await render_pane("#channels/9/Denmark/permissions");
        const allowed = (): (string | undefined)[] =>
            [...pane(container).querySelectorAll('[role="img"][aria-label="Allowed"]')].map(
                (mark) => mark.closest(".channel-permission-name")?.textContent,
            );
        expect(allowed()).toEqual([]);
        choose_dropdown_option(
            pane(container).querySelector<HTMLButtonElement>(
                ":scope .channel-person-check .settings-dropdown button",
            )!,
            "Othello",
        );
        expect(allowed()).toContain("Post messages");
        expect(allowed()).not.toContain("Unsubscribe others");
        // By the choices that are not saved yet.
        choose_in_select(role_menu(container, "Who can post to this channel"), "");
        expect(allowed()).not.toContain("Post messages");
        pane(container).querySelector<HTMLButtonElement>('[aria-label="Stop checking"]')!.click();
        flush();
        expect(allowed()).toEqual([]);
    });

    it("explains why a channel with other topics cannot be general chat only", async () => {
        const state = admin_state({
            topics: {
                9: [
                    {topic: "", max_message_id: 2},
                    {topic: "castles", max_message_id: 1},
                ],
            },
        });
        state.settings_data["zulip_feature_level"] = 404;
        const {container, actions} = await render_pane("#channels/9/Denmark/permissions", state);
        const policy = pane(container).querySelector<HTMLSelectElement>("#id_topics_policy")!;
        const section = policy.closest<HTMLElement>(".settings-subsection")!;
        function choose(value: string): void {
            policy.value = value;
            policy.dispatchEvent(new Event("change", {bubbles: true}));
            flush();
        }
        choose("empty_topic_only");
        expect(actions.calls).toContainEqual(["load_channel_topics", 9]);
        expect(section.querySelector(".settings-banner")!.textContent).toBe(
            "To enable this configuration, all messages in this channel must be in the general chat topic. Consider renaming other topics to general chat.",
        );
        expect(button_with_text(pane(container), "Save changes").disabled).toBe(true);
        choose("disable_empty_topic");
        expect(section.querySelector(".settings-banner")).toBeNull();
        expect(button_with_text(pane(container), "Save changes").disabled).toBe(false);
    });

    it("goes between the filter and the channels with the keyboard", async () => {
        const {container} = await render_pane("#channels/all");
        const filter = container.querySelector<HTMLInputElement>(".filter-field-input")!;
        filter.focus();
        const link = container.querySelector(':scope [data-stream-id="9"] > a');
        key("ArrowDown");
        expect(document.activeElement).toBe(link);
        key("ArrowUp");
        expect(document.activeElement).toBe(filter);
        key("ArrowDown");
        expect(document.activeElement).toBe(link);
        // The list stays as it is until the user opens a channel.
        expect(window.location.hash).toBe("#channels/all");
    });

    it("starts a new channel with the filter's text on Enter", async () => {
        const {container} = await render_pane("#channels/all");
        const filter = container.querySelector<HTMLInputElement>(".filter-field-input")!;
        filter.value = "brand new";
        filter.dispatchEvent(new Event("input", {bubbles: true}));
        flush();
        filter.dispatchEvent(new KeyboardEvent("keydown", {key: "Enter", bubbles: true}));
        await settle();
        expect(window.location.hash).toBe("#channels/new");
        expect(
            container.querySelector<HTMLInputElement>(":scope .create-channel-form input")!.value,
        ).toBe("brand new");
    });

    it("goes through channels and tabs with the keyboard", async () => {
        const {container, actions} = await render_pane("#channels/all");
        await go_to("#channels/9/Denmark/personal");
        choose_side_tab(container, "All");
        key("ArrowDown");
        await settle();
        expect(window.location.hash).toBe("#channels/11/Scotland/personal");
        // From the list, not the filter, where it is text.
        container.querySelector<HTMLElement>(':scope [data-stream-id="11"] > a')!.focus();
        key("S", {shiftKey: true});
        await settle();
        expect(actions.calls).toContainEqual(["subscribe_to_channel", 11]);
        key("V", {shiftKey: true});
        await settle();
        expect(window.location.hash).toBe("#narrow/channel/11-Scotland");

        await go_to("#channels/all");
        container.querySelector<HTMLElement>(':scope [data-stream-id="9"] > a')!.focus();
        key("ArrowLeft");
        await settle();
        expect(window.location.hash).toBe("#channels/available");
        // The row that had the focus may not be in this list.
        if (document.activeElement instanceof HTMLElement) {
            document.activeElement.blur();
        }
        expect(document.activeElement).toBe(document.body);
        key("ArrowLeft");
        await settle();
        expect(window.location.hash).toBe("#channels/subscribed");
        container.querySelector<HTMLElement>(".channels-overlay-close")!.focus();
        key("N");
        await settle();
        expect(window.location.hash).toBe("#channels/new");
    });
});
