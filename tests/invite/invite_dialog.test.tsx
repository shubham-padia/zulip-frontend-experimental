import {flush} from "solid-js";
import {afterEach, describe, expect, it} from "vitest";

import {ApiError} from "../../src/api/client.ts";
import {InviteDialog} from "../../src/invite/invite_dialog.tsx";
import {
    close_invite_dialog,
    is_invite_dialog_open,
    open_invite_dialog,
} from "../../src/invite/invite_state.ts";
import type {AppActions, AppState} from "../../src/state/types.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_channel} from "../fixtures/example_channel.ts";
import {make_system_group, make_user_group} from "../fixtures/example_group.ts";
import {make_user} from "../fixtures/example_user.ts";
import type {RenderedApp} from "../fixtures/render_with_app.tsx";
import {render_with_app} from "../fixtures/render_with_app.tsx";

let rendered: RenderedApp | undefined;

afterEach(async () => {
    close_invite_dialog();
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

// Iago (11) is an administrator, who may invite by email and create
// invitation links; channels 20 and 21 are the default channels.
function invite_state(role = 200): AppState {
    const state = make_app_state({
        users: {11: make_user({user_id: 11, full_name: "Iago", role})},
        user_groups: {
            ...make_system_group("administrators", {members: role <= 200 ? [11] : []}),
            ...make_system_group("members", {members: [11], direct_subgroup_ids: [11]}),
            ...make_system_group("everyone", {direct_subgroup_ids: [14]}),
            24: make_user_group({id: 24, name: "hamletcharacters", can_add_members_group: 14}),
        },
    });
    state.channels = {
        20: make_channel({stream_id: 20, name: "Verona"}),
        21: make_channel({stream_id: 21, name: "Denmark"}),
    };
    state.unsubscribed_channels = {};
    state.realm.realm_can_invite_users_group = 11;
    state.realm.realm_create_multiuse_invite_group = 11;
    state.realm.realm_can_add_subscribers_group = 14;
    state.realm.realm_default_streams = [20, 21];
    state.realm.realm_welcome_message_custom_text = "";
    state.realm.realm_can_access_all_users_group = 15;
    return state;
}

async function render_dialog(
    options: {state?: AppState; actions?: Partial<AppActions>; hash?: string} = {},
): Promise<RenderedApp> {
    window.location.hash = "#inbox";
    await next_task();
    rendered = render_with_app(() => <InviteDialog />, {
        state: options.state ?? invite_state(),
        ...(options.actions !== undefined && {actions: options.actions}),
    });
    if (options.hash === undefined) {
        open_invite_dialog();
        flush();
    } else {
        await go_to(options.hash);
    }
    return rendered;
}

function type(input: HTMLInputElement | HTMLTextAreaElement, text: string): void {
    input.value = text;
    input.dispatchEvent(new InputEvent("input", {bubbles: true}));
    flush();
}

function key(input: Element, name: string): void {
    input.dispatchEvent(new KeyboardEvent("keydown", {key: name, bubbles: true, cancelable: true}));
    flush();
}

function email_field(container: HTMLElement): HTMLElement {
    return container.querySelector<HTMLElement>(".invite-email-field")!;
}

function emails_input(container: HTMLElement): HTMLInputElement {
    return email_field(container).querySelector<HTMLInputElement>(".member-pill-input")!;
}

function pill_names(field: HTMLElement): string[] {
    return [...field.querySelectorAll(".pill-name")].map((name) => name.textContent);
}

function suggestion_names(field: HTMLElement): string[] {
    return [...field.querySelectorAll(".typeahead-item-primary")].map((name) => name.textContent);
}

function choose(select: HTMLSelectElement, value: string): void {
    select.value = value;
    select.dispatchEvent(new Event("change", {bubbles: true}));
    flush();
}

async function submit(container: HTMLElement): Promise<void> {
    container
        .querySelector<HTMLFormElement>(".invite-form")!
        .dispatchEvent(new SubmitEvent("submit", {bubbles: true, cancelable: true}));
    await next_task();
    flush();
}

function tab(container: HTMLElement, label: string): HTMLButtonElement {
    return [...container.querySelectorAll<HTMLButtonElement>(".line-tab")].find(
        (button) => button.textContent === label,
    )!;
}

describe("InviteDialog", () => {
    it("opens at #invite and goes back to the view behind it", async () => {
        const {container} = await render_dialog({hash: "#invite"});
        expect(container.querySelector(".invite-dialog")).not.toBeNull();
        expect(container.querySelector("h2")?.textContent).toBe("Invite users to organization");
        container.querySelector<HTMLButtonElement>(".invite-cancel")!.click();
        await next_task();
        flush();
        expect(window.location.hash).toBe("#inbox");
        expect(container.querySelector(".invite-dialog")).toBeNull();
    });

    it("opens from open_invite_dialog and closes", async () => {
        const {container} = await render_dialog();
        expect(container.querySelector(".invite-dialog")).not.toBeNull();
        container.querySelector<HTMLButtonElement>(".channels-overlay-close")!.click();
        flush();
        expect(is_invite_dialog_open()).toBe(false);
        expect(container.querySelector(".invite-dialog")).toBeNull();
        expect(window.location.hash).toBe("#inbox");
    });

    it("closes when the user goes elsewhere", async () => {
        const {container} = await render_dialog();
        window.history.replaceState(null, "", "#recent");
        window.dispatchEvent(new HashChangeEvent("hashchange"));
        flush();
        expect(container.querySelector(".invite-dialog")).toBeNull();
        expect(window.location.hash).toBe("#recent");
    });

    it("asks the owner of a demo organization for an email first", async () => {
        const state = invite_state(100);
        state.settings_data = {delivery_email: ""};
        const {container} = await render_dialog({state});
        expect(container.querySelector("fieldset")!.disabled).toBe(true);
        expect(container.querySelector<HTMLButtonElement>("[type=submit]")!.disabled).toBe(true);
        const banner = container.querySelector(".settings-banner")!;
        expect(banner.textContent).toContain("Add your email to access this feature.");
        banner.querySelector("button")!.click();
        await next_task();
        flush();
        expect(window.location.hash).toBe("#settings/account-and-privacy");
        expect(is_invite_dialog_open()).toBe(false);
    });

    it("sends email invitations", async () => {
        const {container, actions} = await render_dialog();
        const submit_button = container.querySelector<HTMLButtonElement>(".invite-submit")!;
        expect(submit_button.disabled).toBe(true);
        const email_input = emails_input(container);
        type(email_input, "hamlet-new@zulip.com, not an email");
        expect(submit_button.disabled).toBe(true);
        key(email_input, "Enter");
        // The email becomes a pill; the rest stays, marked invalid.
        expect(pill_names(email_field(container))).toEqual(["hamlet-new@zulip.com"]);
        expect(email_input.value).toBe("not an email");
        expect(email_input.getAttribute("aria-invalid")).toBe("true");
        expect(submit_button.disabled).toBe(false);
        type(email_input, "othello-new@zulip.com");
        expect(email_input.getAttribute("aria-invalid")).toBeNull();
        choose(container.querySelector<HTMLSelectElement>(".invite-expiry")!, "1440");
        await submit(container);
        expect(actions.calls).toEqual([
            [
                "send_invites",
                {
                    invite_as: 400,
                    expires_in_minutes: 1440,
                    include_realm_default_subscriptions: true,
                    stream_ids: [],
                    group_ids: [],
                    emails: ["hamlet-new@zulip.com", "othello-new@zulip.com"],
                    notify_referrer_on_join: true,
                },
            ],
        ]);
        expect(container.querySelector("[role='status']")?.textContent).toBe(
            "Users invited successfully.",
        );
        expect(pill_names(email_field(container))).toEqual([]);
        expect(emails_input(container).value).toBe("");
    });

    it("invites guests to the channels and groups chosen", async () => {
        const {container, actions} = await render_dialog();
        type(emails_input(container), "guest@zulip.com");
        const role = container.querySelector<HTMLSelectElement>(".invite-role")!;
        expect([...role.options].map((option) => option.textContent)).toEqual([
            "Guests",
            "Members",
            "Moderators",
            "Administrators",
        ]);
        choose(role, "600");
        // Guests do not get the default channels.
        expect(container.querySelector<HTMLInputElement>(".invite-default-channels")!.checked).toBe(
            false,
        );
        const channels = container.querySelector<HTMLElement>(".invite-channels")!;
        expect(pill_names(channels)).toEqual([]);
        // The channel pills suggest every channel before anything is
        // typed.
        const channel_input = channels.querySelector<HTMLInputElement>(".member-pill-input")!;
        channel_input.click();
        flush();
        expect(suggestion_names(channels)).toEqual(["Denmark", "Verona"]);
        type(channel_input, "#ver");
        expect(suggestion_names(channels)).toEqual(["Verona"]);
        key(channel_input, "Enter");
        expect(pill_names(channels)).toEqual(["Verona"]);
        const groups = container.querySelector<HTMLElement>(".invite-groups")!;
        const group_input = groups.querySelector<HTMLInputElement>(".member-pill-input")!;
        type(group_input, "ham");
        key(group_input, "Tab");
        expect(pill_names(groups)).toEqual(["hamletcharacters"]);
        container.querySelector<HTMLInputElement>(".invite-custom-welcome")!.click();
        flush();
        type(
            container.querySelector<HTMLTextAreaElement>(":scope .invite-welcome-text textarea")!,
            "Welcome to Verona!",
        );
        await submit(container);
        expect(actions.calls).toEqual([
            [
                "send_invites",
                {
                    invite_as: 600,
                    expires_in_minutes: 14_400,
                    include_realm_default_subscriptions: false,
                    stream_ids: [20],
                    group_ids: [24],
                    welcome_message_custom_text: "Welcome to Verona!",
                    emails: ["guest@zulip.com"],
                    notify_referrer_on_join: true,
                },
            ],
        ]);
    });

    it("starts the channel pills with the default channels", async () => {
        const {container, actions} = await render_dialog();
        const channels = container.querySelector<HTMLElement>(".invite-channels")!;
        // The default channels hide the picker, as in the web app.
        expect(channels.querySelector(".member-pill-field")).toBeNull();
        const defaults = channels.querySelector<HTMLInputElement>(".invite-default-channels")!;
        defaults.click();
        flush();
        expect(pill_names(channels)).toEqual(["Verona", "Denmark"]);
        const input = channels.querySelector<HTMLInputElement>(".member-pill-input")!;
        // Tab in the empty input moves on rather than picks.
        input.dispatchEvent(new FocusEvent("focus"));
        flush();
        key(input, "Tab");
        expect(pill_names(channels)).toEqual(["Verona", "Denmark"]);
        input.focus();
        key(input, "Backspace");
        key(document.activeElement!, "Backspace");
        expect(pill_names(channels)).toEqual(["Verona"]);
        type(emails_input(container), "new@zulip.com");
        await submit(container);
        expect(actions.calls[0]?.[1]).toMatchObject({
            include_realm_default_subscriptions: false,
            stream_ids: [20],
        });
        // Choosing a role other than guest goes back to the defaults.
        choose(container.querySelector<HTMLSelectElement>(".invite-role")!, "300");
        expect(defaults.checked).toBe(true);
        defaults.click();
        flush();
        expect(pill_names(channels)).toEqual(["Verona", "Denmark"]);
    });

    it("tells how many users guests will see, where they may not see everyone", async () => {
        const state = invite_state();
        state.realm.realm_can_access_all_users_group = 14;
        state.users[12] = make_user({user_id: 12, full_name: "Othello"});
        state.users[13] = make_user({user_id: 13, full_name: "Welcome Bot", is_bot: true});
        const {container, actions, update} = await render_dialog({state});
        const note = (): string | undefined =>
            container.querySelector(".invite-guest-visible-users")?.textContent;
        expect(note()).toBeUndefined();
        choose(container.querySelector<HTMLSelectElement>(".invite-role")!, "600");
        expect(note()).toBe("Guests will be able to see 0 users in their channels when they join.");
        const defaults = container.querySelector<HTMLInputElement>(".invite-default-channels")!;
        defaults.click();
        flush();
        // The note waits for the channels' subscribers.
        expect(note()).toBeUndefined();
        expect(actions.calls).toEqual([
            ["load_channel_subscribers", 20],
            ["load_channel_subscribers", 21],
        ]);
        update((draft) => {
            draft.channel_subscribers[20] = {status: "loaded", subscribed: {11: true, 13: true}};
            draft.channel_subscribers[21] = {
                status: "failed",
                subscribed: {11: true, 12: true},
            };
        });
        expect(note()).toBe("Guests will be able to see 2 users in their channels when they join.");
        const channels = container.querySelector<HTMLElement>(".invite-channels")!;
        defaults.click();
        flush();
        expect(note()).toBe("Guests will be able to see 0 users in their channels when they join.");
        const input = channels.querySelector<HTMLInputElement>(".member-pill-input")!;
        type(input, "Verona");
        key(input, "Enter");
        expect(note()).toBe("Guests will be able to see 1 users in their channels when they join.");
        // Guests who may see everyone get no note.
        update((draft) => {
            draft.realm.realm_can_access_all_users_group = 15;
        });
        expect(note()).toBeUndefined();
    });

    it("shows a custom time that the list has as that choice once sent", async () => {
        const {container} = await render_dialog();
        const expiry = container.querySelector<HTMLSelectElement>(".invite-expiry")!;
        choose(expiry, "custom");
        type(container.querySelector<HTMLInputElement>(".invite-custom-value")!, "3");
        type(emails_input(container), "a@b.com");
        await submit(container);
        expect(expiry.value).toBe("4320");
        expect(container.querySelector(".invite-custom-value")).toBeNull();
    });

    it("creates a reusable invitation link", async () => {
        const {container, actions} = await render_dialog();
        tab(container, "Invitation link").click();
        flush();
        expect(container.querySelector(".invite-email-field")).toBeNull();
        choose(container.querySelector<HTMLSelectElement>(".invite-expiry")!, "custom");
        const custom = container.querySelector<HTMLInputElement>(".invite-custom-value")!;
        type(custom, "0");
        expect(container.querySelector<HTMLButtonElement>(".invite-submit")!.disabled).toBe(true);
        type(custom, "2");
        choose(container.querySelector<HTMLSelectElement>(".invite-custom-unit")!, "hours");
        expect(container.querySelector(".invite-expiry-description")?.textContent).toMatch(
            /^Expires on /,
        );
        await submit(container);
        expect(actions.calls).toEqual([
            [
                "create_invite_link",
                {
                    invite_as: 400,
                    expires_in_minutes: 120,
                    include_realm_default_subscriptions: true,
                    stream_ids: [],
                    group_ids: [],
                },
            ],
        ]);
        expect(container.querySelector(".invite-link")?.textContent).toBe(
            "http://localhost:9991/join/abcdefghijklmnopqrstuvwx/",
        );
    });

    it("shows which emails failed, and keeps them to fix", async () => {
        const {container} = await render_dialog({
            actions: {
                async send_invites() {
                    await Promise.resolve();
                    throw new ApiError({
                        msg: "Some of those addresses are already using Zulip, so we didn't send them an invitation. We did send invitations to everyone else!",
                        code: "INVITATION_FAILED",
                        http_status: 400,
                        body: {
                            code: "INVITATION_FAILED",
                            errors: [["hamlet@zulip.com", "Already has an account.", false]],
                            sent_invitations: true,
                            license_limit_reached: false,
                            daily_limit_reached: false,
                        },
                    });
                },
            },
        });
        const input = emails_input(container);
        type(input, "hamlet@zulip.com, new-user@zulip.com");
        key(input, "Enter");
        await submit(container);
        expect(container.querySelector(":scope [role='alert'] li")?.textContent).toBe(
            "hamlet@zulip.com: Already has an account.",
        );
        expect(pill_names(email_field(container))).toEqual(["hamlet@zulip.com"]);
    });

    it("advises what to do when invitations fail", async () => {
        const state = invite_state();
        state.settings_data = {realm_can_manage_billing_group: 15};
        const {container, update} = await render_dialog({
            state,
            actions: {
                async send_invites() {
                    await Promise.resolve();
                    throw new ApiError({
                        msg: "Some of those users could not be invited.",
                        code: "INVITATION_FAILED",
                        http_status: 400,
                        body: {
                            code: "INVITATION_FAILED",
                            errors: [["hamlet@zulip.com", "Account has been deactivated.", true]],
                            sent_invitations: false,
                            license_limit_reached: true,
                            daily_limit_reached: true,
                        },
                    });
                },
            },
        });
        type(emails_input(container), "hamlet@zulip.com");
        await submit(container);
        const texts = (): string[] =>
            [...container.querySelectorAll(":scope [role='alert'] .invite-banner-text")].map(
                (paragraph) => paragraph.textContent,
            );
        expect(texts()).toEqual([
            "Some of those users could not be invited.",
            "Please contact support for an exception or add users with a reusable invite link.",
            "You can reactivate deactivated users from organization settings.",
            "To invite users, please increase the number of licenses or deactivate inactive users.",
        ]);

        update((draft) => {
            draft.users[11]!.role = 400;
            draft.realm.realm_can_invite_users_group = 14;
            draft.settings_data["realm_can_manage_billing_group"] = 11;
            draft.user_groups[11]!.members = [];
        });
        expect(texts().slice(2)).toEqual([
            "Organization administrators can reactivate deactivated users.",
            "Please ask a user with billing permission to increase the number of licenses or deactivate inactive users, and try again.",
        ]);
    });

    it("suggests setup steps to administrators, whose links close it", async () => {
        const state = invite_state();
        state.settings_data = {realm_description: "", realm_icon_source: "G"};
        state.custom_profile_fields = [];
        const {container, update} = await render_dialog({state});
        const steps = (): string[] =>
            [...container.querySelectorAll(":scope .invite-setup-tips li")].map(
                (step) => step.textContent,
            );
        const profile_fields_step =
            "Configure default new user settings and custom profile fields.";
        expect(steps()).toEqual(["Configure your organization's login page.", profile_fields_step]);
        update((draft) => {
            draft.settings_data["realm_description"] = "Everything about Zulip.";
        });
        expect(steps()).toEqual([
            "Upload a profile picture for your organization.",
            profile_fields_step,
        ]);
        container.querySelector<HTMLAnchorElement>(":scope .invite-setup-tips a")!.click();
        flush();
        expect(is_invite_dialog_open()).toBe(false);

        open_invite_dialog();
        flush();
        update((draft) => {
            draft.users[11]!.role = 400;
        });
        expect(container.querySelector(".invite-setup-tips")).toBeNull();
    });

    it("offers only what the user may do, live", async () => {
        const state = invite_state(400);
        state.realm.realm_create_multiuse_invite_group = 14;
        const {container, update} = await render_dialog({state});
        const email_tab = tab(container, "Email invitation");
        expect(email_tab.getAttribute("aria-disabled")).toBe("true");
        expect(email_tab.dataset["tooltip"]).toBe(
            "You do not have permissions to send invite emails in this organization.",
        );
        email_tab.click();
        flush();
        expect(tab(container, "Invitation link").getAttribute("aria-selected")).toBe("true");
        // Only administrators write the Welcome Bot's message.
        expect(container.querySelector(".invite-custom-welcome")).toBeNull();
        update((draft) => {
            draft.realm.realm_create_multiuse_invite_group = 11;
        });
        expect(container.querySelector(".invite-dialog")).toBeNull();
        expect(is_invite_dialog_open()).toBe(false);
    });

    it("does not open at #invite for users who may not invite", async () => {
        const state = invite_state(400);
        const {container} = await render_dialog({state, hash: "#invite"});
        await next_task();
        flush();
        expect(container.querySelector(".invite-dialog")).toBeNull();
        expect(window.location.hash).toBe("#inbox");
    });
});
