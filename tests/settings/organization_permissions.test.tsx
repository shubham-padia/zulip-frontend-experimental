import {flush} from "solid-js";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";
import * as z from "zod/mini";

import {OrganizationPermissions} from "../../src/settings/sections/organization_permissions.tsx";
import {json_response, stub_fetch_routes, success_response} from "../fixtures/fetch.ts";
import {
    DESDEMONA,
    HAMLET,
    IAGO,
    button,
    change_select,
    checkbox,
    dev_state,
    has_button,
    request_params,
    settle,
    subsection,
    toggle,
    type_into,
} from "../fixtures/realm_sections.ts";
import type {RenderedApp} from "../fixtures/render_with_app.tsx";
import {render_with_app} from "../fixtures/render_with_app.tsx";

const supported_settings_schema = z.looseObject({realm: z.record(z.string(), z.unknown())});

let rendered: RenderedApp | undefined;

beforeEach(() => {
    HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) {
        this.open = true;
    });
    HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) {
        this.open = false;
    });
});

afterEach(() => {
    rendered?.dispose();
    rendered = undefined;
    vi.unstubAllGlobals();
});

function render(user_id: number, fields: Record<string, unknown> = {}): RenderedApp {
    rendered = render_with_app(() => <OrganizationPermissions />, {
        state: dev_state(user_id, {
            realm_domains: [{domain: "zulip.com", allow_subdomains: false}],
            ...fields,
        }),
    });
    return rendered;
}

function picker(section: HTMLElement, label: string): HTMLElement {
    const field = [...section.querySelectorAll<HTMLElement>(".realm-group-setting")].find(
        (element) => element.querySelector("label")?.textContent === label,
    );
    if (field === undefined) {
        throw new Error(`No picker ${label}`);
    }
    return field;
}

function select(container: HTMLElement, id: string): HTMLSelectElement {
    return container.querySelector<HTMLSelectElement>(`#${id}`)!;
}

function pill_texts(field: HTMLElement): string[] {
    return [...field.querySelectorAll(".group-setting-pill")].map((pill) => pill.textContent ?? "");
}

// The recorded server is older than can_create_calls_group.
function with_calls_group(permission_settings: unknown): unknown {
    const settings = supported_settings_schema.parse(permission_settings);
    return {
        ...settings,
        realm: {
            ...settings.realm,
            can_create_calls_group: settings.realm["can_create_groups"],
        },
    };
}

describe("OrganizationPermissions", () => {
    it("shows every subsection with the server's values", () => {
        const {container} = render(DESDEMONA);
        expect(
            [...container.querySelectorAll(".settings-subsection-title")].map(
                (title) => title.textContent,
            ),
        ).toEqual([
            "Joining the organization",
            "Channel permissions",
            "Group permissions",
            "Direct message permissions",
            "Message editing",
            "Moving messages",
            "Message deletion",
            "User identity",
            "Guests",
            "Call settings",
            "Other permissions",
        ]);
        const join = subsection(container, "Joining the organization");
        expect(pill_texts(picker(join, "Who can send email invitations to new users"))).toEqual([
            "Everyone except guests(16)",
        ]);
        expect(
            join.querySelector<HTMLSelectElement>("#id_realm_org_join_restrictions")!.value,
        ).toBe("no_disposable_email");
        const channels = subsection(container, "Channel permissions");
        expect(
            channels.querySelector<HTMLSelectElement>(
                "#id_realm_can_create_web_public_channel_group",
            )!.value,
        ).toBe("10");
        expect(
            [
                ...channels.querySelectorAll<HTMLOptionElement>(
                    ":scope #id_realm_can_create_web_public_channel_group option",
                ),
            ].map((option) => option.textContent),
        ).toEqual(["Admins and moderators", "Admins", "Owners", "Nobody"]);
        const label = picker(
            channels,
            "Who can configure the per-channel general chat topic configuration (also requires being a channel administrator)",
        );
        expect(label.querySelectorAll(":scope label i")).toHaveLength(2);
        expect(container.querySelector(".settings-banner")).toBeNull();
    });

    it("saves a group setting with its old value", async () => {
        const fetch_mock = stub_fetch_routes({"/json/realm": () => success_response({})});
        const {container} = render(DESDEMONA);
        const groups = subsection(container, "Group permissions");
        const field = picker(groups, "Who can create user groups");
        field.querySelector<HTMLButtonElement>(".pill-remove")!.click();
        flush();
        expect(pill_texts(field)).toEqual([]);
        expect(field.querySelector("input")!.placeholder).toBe(
            "Nobody. Add roles, groups or users",
        );
        button(groups, "Save changes").click();
        await settle();
        expect(fetch_mock.mock.calls[0]![1]!.method).toBe("PATCH");
        expect(request_params(fetch_mock)).toEqual({
            can_create_groups: JSON.stringify({new: 9, old: 14}),
        });
        expect(has_button(groups, "Save changes")).toBe(false);
    });

    it("adds groups and users from the suggestions", async () => {
        const fetch_mock = stub_fetch_routes({"/json/realm": () => success_response({})});
        const {container} = render(DESDEMONA);
        const section = subsection(container, "Other permissions");
        const field = picker(section, "Who can add custom emoji");
        const input = field.querySelector("input")!;
        input.focus();
        flush();
        type_into(input, "hamlet");
        expect(input.getAttribute("aria-expanded")).toBe("true");
        input.dispatchEvent(new KeyboardEvent("keydown", {key: "Enter", bubbles: true}));
        flush();
        type_into(input, "Zoe");
        input.dispatchEvent(new KeyboardEvent("keydown", {key: "Enter", bubbles: true}));
        flush();
        expect(pill_texts(field)).toHaveLength(3);
        button(section, "Save changes").click();
        await settle();
        expect(JSON.parse(request_params(fetch_mock)["can_add_custom_emoji_group"]!)).toEqual({
            new: {direct_subgroups: [14, 24], direct_members: [7]},
            old: 14,
        });
    });

    it("keeps unmatched text from being saved, and removes pills with Backspace", () => {
        const {container} = render(IAGO);
        const section = subsection(container, "Other permissions");
        const field = picker(section, "Who can create any bot");
        const input = field.querySelector("input")!;
        input.focus();
        type_into(input, "zzzz");
        input.dispatchEvent(new KeyboardEvent("keydown", {key: "Enter", bubbles: true}));
        flush();
        expect(input.getAttribute("aria-invalid")).toBe("true");
        type_into(input, "");
        input.dispatchEvent(new KeyboardEvent("keydown", {key: "Backspace", bubbles: true}));
        flush();
        expect(pill_texts(field)).toHaveLength(1);
        const pill = field.querySelector(".group-setting-pill");
        expect(document.activeElement).toBe(pill);
        pill!.dispatchEvent(new KeyboardEvent("keydown", {key: "Backspace", bubbles: true}));
        flush();
        expect(pill_texts(field)).toEqual([]);
        expect(document.activeElement).toBe(input);
        expect(button(section, "Save changes").disabled).toBe(false);
        type_into(input, "a");
        expect(button(section, "Save changes").disabled).toBe(true);
        expect(input.getAttribute("aria-expanded")).toBe("true");
        input.dispatchEvent(new KeyboardEvent("keydown", {key: "Escape", bubbles: true}));
        flush();
        expect(input.getAttribute("aria-expanded")).toBe("false");
        expect(document.activeElement).toBe(input);
    });

    it("shows another client's change", () => {
        const app = render(IAGO);
        const field = picker(
            subsection(app.container, "Moving messages"),
            "Who can resolve topics",
        );
        expect(pill_texts(field)[0]).toContain("Everyone including guests");
        app.update((draft) => {
            draft.settings_data["realm_can_resolve_topics_group"] = 12;
        });
        expect(pill_texts(field)[0]).toContain("Moderators");
    });

    it("lets administrators change all but owners' settings", () => {
        const {container} = render(IAGO);
        const join = subsection(container, "Joining the organization");
        expect(checkbox(join, "Invitations are required").disabled).toBe(true);
        expect(
            picker(join, "Who can send email invitations to new users").querySelector("input")!
                .disabled,
        ).toBe(true);
        expect(
            picker(
                subsection(container, "Group permissions"),
                "Who can create user groups",
            ).querySelector("input")!.disabled,
        ).toBe(true);
        expect(
            picker(
                subsection(container, "Channel permissions"),
                "Who can create public channels",
            ).querySelector("input")!.disabled,
        ).toBe(false);
        // No [Configure] link, which is for owners.
        change_select(
            join.querySelector("#id_realm_org_join_restrictions")!,
            "only_selected_domain",
        );
        expect(join.querySelector(".realm-link-button")).toBeNull();
    });

    it("shows members the settings read-only", () => {
        const {container} = render(HAMLET);
        expect(container.querySelector(".settings-banner")!.textContent).toBe(
            "Only organization administrators can edit these settings.",
        );
        expect(
            [...container.querySelectorAll<HTMLInputElement>("input, select")].every(
                (element) => element.disabled,
            ),
        ).toBe(true);
        const field = picker(subsection(container, "Other permissions"), "Who can create any bot");
        expect(field.querySelector(".pill-remove")).toBeNull();
    });

    it("saves the join restriction and waiting period", async () => {
        const fetch_mock = stub_fetch_routes({"/json/realm": () => success_response({})});
        const {container} = render(DESDEMONA);
        const join = subsection(container, "Joining the organization");
        change_select(
            join.querySelector("#id_realm_org_join_restrictions")!,
            "only_selected_domain",
        );
        expect(join.querySelector(".realm-dependent-text")!.textContent).toBe(
            "Allowed domains: zulip.com [Configure]",
        );
        const waiting = join.querySelectorAll<HTMLSelectElement>("select")[1]!;
        change_select(waiting, "custom_period");
        const custom = join.querySelector<HTMLInputElement>(".realm-time-limit-custom-input")!;
        type_into(custom, "x");
        expect(button(join, "Save changes").disabled).toBe(true);
        type_into(custom, "10");
        button(join, "Save changes").click();
        await settle();
        expect(request_params(fetch_mock)).toEqual({
            emails_restricted_to_domains: "true",
            disallow_disposable_email_addresses: "false",
            waiting_period_threshold: "10",
        });
    });

    it("sends nothing for a waiting period put back by hand", () => {
        const {container} = render(DESDEMONA);
        const join = subsection(container, "Joining the organization");
        const waiting = join.querySelectorAll<HTMLSelectElement>("select")[1]!;
        change_select(waiting, "3");
        expect(has_button(join, "Save changes")).toBe(true);
        change_select(waiting, "0");
        expect(has_button(join, "Save changes")).toBe(false);
    });

    it("opens the domains dialog when restricting to no domains", async () => {
        const {container} = render(DESDEMONA, {realm_domains: []});
        const join = subsection(container, "Joining the organization");
        change_select(
            join.querySelector("#id_realm_org_join_restrictions")!,
            "only_selected_domain",
        );
        expect(container.querySelector("dialog")!.open).toBe(true);
        expect(join.querySelector(".realm-dependent-text")!.textContent).toBe(
            "Allowed domains: None [Configure]",
        );
        button(container.querySelector("dialog")!, "Close").click();
        await settle();
        expect(container.querySelector("dialog")).toBeNull();
        button(join, "[Configure]").click();
        flush();
        expect(container.querySelector("dialog")).not.toBeNull();
    });

    it("lists subdomains in the allowed domains", () => {
        const {container} = render(DESDEMONA, {
            realm_emails_restricted_to_domains: true,
            realm_domains: [
                {domain: "zulip.com", allow_subdomains: true},
                {domain: "acme.com", allow_subdomains: false},
            ],
        });
        expect(container.querySelector(".realm-dependent-text")!.textContent).toBe(
            "Allowed domains: *.zulip.com and acme.com [Configure]",
        );
    });

    it("tells administrators that only owners change how users join", () => {
        const banner = (user_id: number): string | null | undefined => {
            const {container} = render(user_id);
            return subsection(container, "Joining the organization").querySelector(
                ".settings-banner",
            )?.textContent;
        };
        expect(banner(IAGO)).toBe("Only organization owners can edit these settings.");
        expect(banner(DESDEMONA)).toBeUndefined();
    });

    it("keeps owners without an email address from requiring invitations", () => {
        const {container} = render(DESDEMONA, {delivery_email: ""});
        expect(
            checkbox(subsection(container, "Joining the organization"), "Invitations").disabled,
        ).toBe(true);
    });

    it("saves message editing limits", async () => {
        const fetch_mock = stub_fetch_routes({"/json/realm": () => success_response({})});
        const {container} = render(IAGO);
        const editing = subsection(container, "Message editing");
        const select = editing.querySelectorAll<HTMLSelectElement>("select")[1]!;
        expect(select.value).toBe("600");
        change_select(select, "custom_period");
        const custom = editing.querySelector<HTMLInputElement>(".realm-time-limit-custom-input")!;
        expect(custom.value).toBe("10");
        expect(editing.querySelector(".realm-time-limit-unit")!.textContent).toBe("minutes");
        type_into(custom, "1");
        expect(editing.querySelector(".realm-time-limit-unit")!.textContent).toBe("minute");
        type_into(custom, "abc");
        expect(editing.querySelector(".realm-time-limit-unit")!.textContent).toBe("minutes");
        expect(button(editing, "Save changes").disabled).toBe(true);
        type_into(custom, "15");
        change_select(
            editing.querySelector("#id_realm_message_edit_history_visibility_policy")!,
            "moves",
        );
        button(editing, "Save changes").click();
        await settle();
        expect(request_params(fetch_mock)).toEqual({
            message_content_edit_limit_seconds: "900",
            message_edit_history_visibility_policy: "moves",
        });
        // Without editing, the time limit does not apply.
        toggle(checkbox(editing, "Allow message editing"));
        expect(select.disabled).toBe(true);
    });

    it("saves unlimited moving and deleting, and sends nothing for an unchanged limit", async () => {
        const fetch_mock = stub_fetch_routes({"/json/realm": () => success_response({})});
        const {container} = render(IAGO);
        const moving = subsection(container, "Moving messages");
        const [within, between] = [...moving.querySelectorAll<HTMLSelectElement>("select")];
        change_select(within!, "any_time");
        change_select(between!, "custom_period");
        button(moving, "Save changes").click();
        await settle();
        expect(request_params(fetch_mock)).toEqual({
            move_messages_within_stream_limit_seconds: '"unlimited"',
        });

        const deletion = subsection(container, "Message deletion");
        change_select(deletion.querySelector("select")!, "any_time");
        button(deletion, "Save changes").click();
        await settle();
        expect(request_params(fetch_mock, 1)).toEqual({
            message_content_delete_limit_seconds: '"unlimited"',
        });
    });

    it("disables the initiator picker while no one may authorize", () => {
        const app = render(IAGO);
        const dms = subsection(app.container, "Direct message permissions");
        const initiator = picker(dms, "Who can start a direct message conversation");
        expect(initiator.querySelector("input")!.disabled).toBe(false);
        app.update((draft) => {
            draft.settings_data["realm_direct_message_permission_group"] = 9;
        });
        expect(initiator.querySelector("input")!.disabled).toBe(true);
    });

    it("saves identity settings, and follows the server's own limits", async () => {
        const fetch_mock = stub_fetch_routes({"/json/realm": () => success_response({})});
        const {container} = render(IAGO, {server_name_changes_disabled: true});
        const identity = subsection(container, "User identity");
        const names = checkbox(identity, "Prevent users from changing their name");
        expect(names.checked).toBe(true);
        expect(names.disabled).toBe(true);
        toggle(checkbox(identity, "Require unique names"));
        toggle(checkbox(identity, "Prevent users from changing their email address"));
        toggle(checkbox(identity, "Prevent users from changing their avatar"));
        button(identity, "Save changes").click();
        await settle();
        expect(request_params(fetch_mock)).toEqual({
            require_unique_names: "true",
            email_changes_disabled: "true",
            avatar_changes_disabled: "true",
        });
    });

    it("saves guest settings", async () => {
        const fetch_mock = stub_fetch_routes({"/json/realm": () => success_response({})});
        const {container} = render(IAGO);
        const guests = subsection(container, "Guests");
        const access = guests.querySelector<HTMLSelectElement>(
            "#id_realm_can_access_all_users_group",
        )!;
        expect([...access.querySelectorAll("option")].map((option) => option.textContent)).toEqual([
            "Admins, moderators, members and guests",
            "Admins, moderators and members",
        ]);
        change_select(access, "14");
        toggle(checkbox(guests, "Warn when composing a DM to a guest"));
        toggle(checkbox(guests, "Display “(guest)”"));
        button(guests, "Save changes").click();
        await settle();
        expect(request_params(fetch_mock)).toEqual({
            can_access_all_users_group: JSON.stringify({new: 14, old: 15}),
            enable_guest_user_dm_warning: "false",
            enable_guest_user_indicator: "false",
        });
    });

    it("needs Zulip Cloud Plus to limit what guests see, on Zulip Cloud", () => {
        const access = (container: HTMLElement): HTMLSelectElement =>
            container.querySelector<HTMLSelectElement>("#id_realm_can_access_all_users_group")!;
        const {container} = render(IAGO, {realm_plan_type: 3, realm_can_manage_billing_group: 13});
        expect(access(container).disabled).toBe(true);
        expect(
            access(container).closest<HTMLElement>("[data-tooltip]")!.dataset["tooltip"],
        ).toMatch(/^This feature is available on Zulip Cloud Plus\./);
        rendered?.dispose();
        expect(access(render(IAGO, {realm_plan_type: 10}).container).disabled).toBe(false);
    });

    it("saves web-public channel settings", async () => {
        const fetch_mock = stub_fetch_routes({"/json/realm": () => success_response({})});
        const {container} = render(IAGO);
        const channels = subsection(container, "Channel permissions");
        change_select(
            channels.querySelector("#id_realm_can_create_web_public_channel_group")!,
            "11",
        );
        button(channels, "Save changes").click();
        await settle();
        expect(request_params(fetch_mock)).toEqual({
            can_create_web_public_channel_group: "11",
        });
        toggle(checkbox(channels, "Allow creating web-public channels"));
        expect(channels.querySelector("#id_realm_can_create_web_public_channel_group")).toBeNull();
    });

    it("limits plan features on the free plan", () => {
        const {container} = render(DESDEMONA, {zulip_plan_is_not_limited: false});
        const channels = subsection(container, "Channel permissions");
        expect(channels.querySelector(".settings-banner")!.textContent).toContain(
            "Available on Zulip Cloud Standard.",
        );
        expect(checkbox(channels, "Allow creating web-public channels").disabled).toBe(true);
        expect(
            picker(
                subsection(container, "Group permissions"),
                "Who can create user groups",
            ).querySelector("input")!.disabled,
        ).toBe(true);
    });

    it("hides AI summaries where the server has none", () => {
        const {container} = render(IAGO, {server_can_summarize_topics: false});
        expect(container.textContent).not.toContain("Who can use AI summaries");
    });

    it("shows the server's error", async () => {
        stub_fetch_routes({
            "/json/realm": () =>
                json_response(400, {result: "error", msg: "Invalid group", code: "BAD_REQUEST"}),
        });
        const {container} = render(IAGO);
        const other = subsection(container, "Other permissions");
        const field = picker(other, "Who can create any bot");
        field.querySelector<HTMLButtonElement>(".pill-remove")!.click();
        flush();
        button(other, "Save changes").click();
        await settle();
        expect(other.querySelector("[role=alert]")!.textContent).toBe("Invalid group");
    });

    it("saves a custom Jitsi server, and refuses an invalid one", async () => {
        const fetch_mock = stub_fetch_routes({"/json/realm": () => success_response({})});
        const {container} = render(IAGO);
        const section = subsection(container, "Call settings");
        const jitsi = select(section, "id_realm_jitsi_server_url");
        expect(jitsi.querySelector("option")!.textContent).toBe("https://meet.jit.si (default)");
        change_select(jitsi, "custom");
        const url = section.querySelector<HTMLInputElement>(
            "#id_realm_jitsi_server_url_custom_input",
        )!;
        type_into(url, "not a url");
        expect(button(section, "Save changes").disabled).toBe(true);
        expect(
            section.querySelector(".settings-save-button-wrapper")!.getAttribute("data-tooltip"),
        ).toBe("Cannot save invalid Jitsi server URL.");
        type_into(url, "https://jitsi.example.com");
        button(section, "Save changes").click();
        await settle();
        expect(request_params(fetch_mock)).toEqual({
            jitsi_server_url: '"https://jitsi.example.com"',
        });
    });

    it("hides the Jitsi server for other call providers", async () => {
        const fetch_mock = stub_fetch_routes({"/json/realm": () => success_response({})});
        const {container} = render(IAGO, {
            realm_jitsi_server_url: "https://jitsi.example.com",
            server_jitsi_server_url: null,
        });
        const section = subsection(container, "Call settings");
        const jitsi = select(section, "id_realm_jitsi_server_url");
        expect(jitsi.value).toBe("custom");
        expect(jitsi.querySelector("option")!.textContent).toBe("Disabled");
        change_select(jitsi, "server_default");
        change_select(select(section, "id_realm_video_chat_provider"), "0");
        expect(section.querySelector("#id_realm_jitsi_server_url")).toBeNull();
        button(section, "Save changes").click();
        await settle();
        expect(request_params(fetch_mock)).toEqual({
            video_chat_provider: "0",
            jitsi_server_url: '"default"',
        });
    });

    it("saves who may create calls, unless calls are disabled", async () => {
        const fetch_mock = stub_fetch_routes({"/json/realm": () => success_response({})});
        const label = "Who can create voice and video call links";
        const state = dev_state(IAGO);
        const permission_settings = state.settings_data["server_supported_permission_settings"];
        const {container} = render(IAGO, {
            realm_can_create_calls_group: 11,
            server_supported_permission_settings: with_calls_group(permission_settings),
        });
        const section = subsection(container, "Call settings");
        expect(pill_texts(picker(section, label))).toHaveLength(1);
        picker(section, label)
            .querySelector<HTMLElement>(":scope .group-setting-pill button")!
            .click();
        flush();
        button(section, "Save changes").click();
        await settle();
        expect(request_params(fetch_mock)).toEqual({
            // 9 is role:nobody.
            can_create_calls_group: JSON.stringify({new: 9, old: 11}),
        });
        change_select(select(section, "id_realm_video_chat_provider"), "0");
        expect(picker(section, label).querySelector("input")!.disabled).toBe(true);
    });
});
