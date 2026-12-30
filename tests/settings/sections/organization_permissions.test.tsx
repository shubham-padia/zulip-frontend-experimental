import {flush} from "solid-js";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {OrganizationPermissions} from "../../../src/settings/sections/organization_permissions.tsx";
import {json_response, stub_fetch_routes, success_response} from "../../fixtures/fetch.ts";
import {
    can_change_rule,
    choose_holder,
    chooser_options,
    open_chooser,
    permission_rule,
    press_in_chooser,
    rule_names,
    rule_text,
    type_in_chooser,
} from "../../fixtures/permission_rule.ts";
import {stub_popover_api} from "../../fixtures/popover.ts";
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
} from "../../fixtures/realm_sections.ts";
import type {RenderedApp} from "../../fixtures/render_with_app.tsx";
import {render_with_app} from "../../fixtures/render_with_app.tsx";

let rendered: RenderedApp | undefined;

beforeEach(() => {
    stub_popover_api();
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

function select(container: HTMLElement, id: string): HTMLSelectElement {
    return container.querySelector<HTMLSelectElement>(`#${id}`)!;
}

// The recorded server is older than can_create_calls_group.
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
        expect(
            rule_text(permission_rule(join, "Who can send email invitations to new users")),
        ).toBe("Everyone except guests can send email invitations to new users. / 10 people");
        expect(
            join.querySelector<HTMLSelectElement>("#id_realm_org_join_restrictions")!.value,
        ).toBe("no_disposable_email");
        const channels = subsection(container, "Channel permissions");
        const web_public = permission_rule(channels, "Who can create web-public channels");
        expect(rule_text(web_public)).toBe("Owners can create web-public channels. / 1 person");
        open_chooser(web_public);
        expect(chooser_options(web_public)).toEqual([
            "Moderators",
            "Administrators",
            "Owners ✓",
            "Nobody",
        ]);
        const topics_policy = permission_rule(
            channels,
            "Who can configure the per-channel general chat topic configuration (also requires being a channel administrator)",
        );
        expect(topics_policy.querySelectorAll("i")).toHaveLength(2);
        expect(container.querySelector(".settings-banner")).toBeNull();
    });

    it("saves a group setting with its old value", async () => {
        const fetch_mock = stub_fetch_routes({"/json/realm": () => success_response({})});
        const {container} = render(DESDEMONA);
        const groups = subsection(container, "Group permissions");
        const rule = permission_rule(groups, "Who can create user groups");
        choose_holder(rule, "Nobody");
        expect(rule_text(rule)).toBe("Nobody can create user groups.");
        button(groups, "Save changes").click();
        await settle();
        expect(fetch_mock.mock.calls[0]![1]!.method).toBe("PATCH");
        expect(request_params(fetch_mock)).toEqual({
            can_create_groups: JSON.stringify({new: 9, old: 14}),
        });
        expect(has_button(groups, "Save changes")).toBe(false);
    });

    it("adds groups and users to a role", async () => {
        const fetch_mock = stub_fetch_routes({"/json/realm": () => success_response({})});
        const {container} = render(DESDEMONA);
        const section = subsection(container, "Other permissions");
        const rule = permission_rule(section, "Who can add custom emoji");
        choose_holder(rule, "hamletcharacters");
        open_chooser(rule);
        type_in_chooser(rule, "Zoe");
        press_in_chooser(rule, "Enter");
        expect(rule_text(rule)).toBe(
            "Everyone except guests, hamletcharacters, and Zoe can add custom emoji. / 10 people",
        );
        button(section, "Save changes").click();
        await settle();
        expect(JSON.parse(request_params(fetch_mock)["can_add_custom_emoji_group"]!)).toEqual({
            new: {direct_subgroups: [14, 24], direct_members: [7]},
            old: 14,
        });
    });

    it("tells who has a permission that administrators always have", () => {
        const {container} = render(IAGO, {
            realm_can_add_subscribers_group: 9,
            realm_can_create_write_only_bots_group: 9,
        });
        const subscribers = permission_rule(container, "Who can subscribe others to channels");
        expect(rule_text(subscribers)).toBe(
            "Administrators can subscribe others to channels. / 2 people",
        );
        open_chooser(subscribers);
        expect(chooser_options(subscribers)).toContain("Administrators ✓");
        expect(chooser_options(subscribers)).not.toContain("Nobody");
        expect(
            rule_text(
                permission_rule(container, "Who can create bots that send messages into Zulip"),
            ),
        ).toBe("Only those who can create any bot can create bots that send messages into Zulip.");
    });

    it("shows another client's change", () => {
        const app = render(IAGO);
        const rule = permission_rule(app.container, "Who can resolve topics");
        expect(rule_names(rule)).toEqual(["Everyone including guests"]);
        app.update((draft) => {
            draft.settings_data["realm_can_resolve_topics_group"] = 12;
        });
        expect(rule_names(rule)).toEqual(["Moderators"]);
    });

    it("lets administrators change all but owners' settings", () => {
        const {container} = render(IAGO);
        const join = subsection(container, "Joining the organization");
        expect(checkbox(join, "Invitations are required").disabled).toBe(true);
        const can_change = (label: string): boolean =>
            can_change_rule(permission_rule(container, label));
        expect(can_change("Who can send email invitations to new users")).toBe(false);
        expect(can_change("Who can create user groups")).toBe(false);
        expect(can_change("Who can create public channels")).toBe(true);
        // No [Configure] link, which is for owners.
        change_select(
            join.querySelector("#id_realm_org_join_restrictions")!,
            "only_selected_domain",
        );
        expect(join.querySelector(":scope .realm-dependent-text .text-link")).toBeNull();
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
        expect(container.querySelector(":scope .permission-rule button")).toBeNull();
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

    it("keeps the initiator rule from changing while no one may authorize", () => {
        const app = render(IAGO);
        const initiator = permission_rule(
            app.container,
            "Who can start a direct message conversation",
        );
        expect(can_change_rule(initiator)).toBe(true);
        app.update((draft) => {
            draft.settings_data["realm_direct_message_permission_group"] = 9;
        });
        expect(can_change_rule(initiator)).toBe(false);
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
        const access = permission_rule(guests, "Who can view all other users in the organization");
        open_chooser(access);
        expect(chooser_options(access)).toEqual([
            "Everyone including guests ✓",
            "Everyone except guests",
        ]);
        choose_holder(access, "Everyone except guests");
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
        const access = (container: HTMLElement): HTMLElement =>
            permission_rule(container, "Who can view all other users in the organization");
        const {container} = render(IAGO, {realm_plan_type: 3, realm_can_manage_billing_group: 13});
        expect(can_change_rule(access(container))).toBe(false);
        expect(access(container).dataset["tooltip"]).toMatch(
            /^This feature is available on Zulip Cloud Plus\./,
        );
        rendered?.dispose();
        expect(can_change_rule(access(render(IAGO, {realm_plan_type: 10}).container))).toBe(true);
    });

    it("saves web-public channel settings", async () => {
        const fetch_mock = stub_fetch_routes({"/json/realm": () => success_response({})});
        const {container} = render(IAGO);
        const channels = subsection(container, "Channel permissions");
        choose_holder(
            permission_rule(channels, "Who can create web-public channels"),
            "Administrators",
        );
        button(channels, "Save changes").click();
        await settle();
        expect(request_params(fetch_mock)).toEqual({
            can_create_web_public_channel_group: JSON.stringify({new: 11, old: 10}),
        });
        toggle(checkbox(channels, "Allow creating web-public channels"));
        expect(channels.textContent).not.toContain("can create web-public channels.");
    });

    it("limits plan features on the free plan", () => {
        const {container} = render(DESDEMONA, {zulip_plan_is_not_limited: false});
        const channels = subsection(container, "Channel permissions");
        expect(channels.querySelector(".settings-banner")!.textContent).toContain(
            "Available on Zulip Cloud Standard.",
        );
        expect(checkbox(channels, "Allow creating web-public channels").disabled).toBe(true);
        expect(can_change_rule(permission_rule(container, "Who can create user groups"))).toBe(
            false,
        );
    });

    it("hides AI summaries where the server has none", () => {
        const {container} = render(IAGO, {server_can_summarize_topics: false});
        expect(container.textContent).not.toContain("can use AI summaries");
    });

    it("shows the server's error", async () => {
        stub_fetch_routes({
            "/json/realm": () =>
                json_response(400, {result: "error", msg: "Invalid group", code: "BAD_REQUEST"}),
        });
        const {container} = render(IAGO);
        const other = subsection(container, "Other permissions");
        choose_holder(permission_rule(other, "Who can create any bot"), "Nobody");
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
        const permission_settings = dev_state(IAGO).realm.server_supported_permission_settings;
        const {container} = render(IAGO, {
            realm_can_create_calls_group: 11,
            server_supported_permission_settings: {
                ...permission_settings,
                realm: {
                    ...permission_settings.realm,
                    can_create_calls_group: permission_settings.realm["can_create_groups"],
                },
            },
        });
        const section = subsection(container, "Call settings");
        const rule = permission_rule(section, "Who can create voice and video call links");
        choose_holder(rule, "Nobody");
        button(section, "Save changes").click();
        await settle();
        expect(request_params(fetch_mock)).toEqual({
            // 9 is role:nobody.
            can_create_calls_group: JSON.stringify({new: 9, old: 11}),
        });
        change_select(select(section, "id_realm_video_chat_provider"), "0");
        expect(can_change_rule(rule)).toBe(false);
    });
});
