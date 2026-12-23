import {flush} from "solid-js";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {AccountAndPrivacySection} from "../../../src/settings/sections/account_and_privacy.tsx";
import {make_app_state} from "../../fixtures/app_state.ts";
import {make_user} from "../../fixtures/example_user.ts";
import {json_response, stub_fetch_routes, success_response} from "../../fixtures/fetch.ts";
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
});

afterEach(() => {
    vi.unstubAllGlobals();
    rendered?.dispose();
    rendered = undefined;
});

async function settle(): Promise<void> {
    for (let i = 0; i < 3; i += 1) {
        await new Promise((resolve) => {
            setTimeout(resolve, 0);
        });
        flush();
    }
}

function render_account(
    options: {role?: number; settings?: Record<string, unknown>; other_owner?: boolean} = {},
): RenderedApp {
    const state = make_app_state({
        settings_data: {
            user_id: 11,
            delivery_email: "iago@zulip.com",
            realm_email_auth_enabled: true,
            realm_password_auth_enabled: true,
            realm_enable_read_receipts: true,
            password_max_length: 10,
            password_min_length: 2,
            password_min_guesses: 10000,
            user_settings: {
                send_private_typing_notifications: true,
                send_stream_typing_notifications: false,
                send_read_receipts: true,
                presence_enabled: true,
                allow_private_data_export: false,
                email_address_visibility: 1,
            },
            ...options.settings,
        },
    });
    state.users[11]!.role = options.role ?? 200;
    if (options.other_owner === true) {
        state.users[20] = make_user({user_id: 20, full_name: "Desdemona", role: 100});
    }
    rendered = render_with_app(() => <AccountAndPrivacySection />, {state});
    return rendered;
}

function button(container: HTMLElement, text: string): HTMLButtonElement {
    const found = [...container.querySelectorAll("button")].find(
        (element) => element.textContent.trim() === text,
    );
    return found!;
}

function checkbox(container: HTMLElement, label: RegExp): HTMLInputElement {
    const found = [...container.querySelectorAll("label")].find((element) =>
        label.test(element.textContent),
    );
    return container.querySelector<HTMLInputElement>(`#${found!.htmlFor}`)!;
}

function form_body(init: RequestInit | undefined): Record<string, string> {
    const body = init?.body;
    return Object.fromEntries(
        body instanceof URLSearchParams
            ? body
            : new URLSearchParams(typeof body === "string" ? body : ""),
    );
}

function dialog_input(container: HTMLElement, index = 0): HTMLInputElement {
    return container.querySelectorAll<HTMLInputElement>(":scope dialog input")[index]!;
}

function type(input: HTMLInputElement, value: string): void {
    input.value = value;
    input.dispatchEvent(new Event("input", {bubbles: true}));
    flush();
}

async function submit(container: HTMLElement): Promise<void> {
    container.querySelector<HTMLButtonElement>(":scope dialog button[type=submit]")!.click();
    await settle();
}

describe("AccountAndPrivacySection", () => {
    it("saves privacy settings", async () => {
        const fetch_mock = stub_fetch_routes({"/json/settings": () => success_response({})});
        const {container} = render_account();
        const typing = checkbox(container, /typing direct messages/);
        expect(typing.checked).toBe(true);
        typing.click();
        await settle();
        expect(form_body(fetch_mock.mock.calls[0]![1])).toEqual({
            send_private_typing_notifications: "false",
        });
        const select = container.querySelector<HTMLSelectElement>(
            ":scope .account-email-visibility select",
        )!;
        select.value = "4";
        select.dispatchEvent(new Event("change", {bubbles: true}));
        await settle();
        expect(form_body(fetch_mock.mock.calls[1]![1])).toEqual({email_address_visibility: "4"});
    });

    it("notes when the organization turned off read receipts or export consent", () => {
        const {container} = render_account({
            settings: {realm_enable_read_receipts: false, realm_owner_full_content_access: true},
        });
        expect(container.textContent).toContain(
            "Read receipts are currently disabled in this organization.",
        );
        const export_box = checkbox(container, /export my private data/);
        expect(export_box.checked).toBe(true);
        expect(export_box.disabled).toBe(true);
    });

    it("updates live from events", () => {
        const {container, update} = render_account();
        update((draft) => {
            draft.settings_data["user_settings"] = {
                send_private_typing_notifications: false,
                presence_enabled: true,
                email_address_visibility: 1,
            };
            draft.settings_data["delivery_email"] = "new@zulip.com";
        });
        expect(checkbox(container, /typing direct messages/).checked).toBe(false);
        expect(container.querySelector<HTMLInputElement>(".account-email-input")!.value).toBe(
            "new@zulip.com",
        );
        expect(container.textContent).not.toContain("export my private data");
    });

    it("lets an admin who is not the only owner change their role", async () => {
        const fetch_mock = stub_fetch_routes({"/json/users/11": () => success_response({})});
        const {container} = render_account();
        const select = container.querySelector<HTMLSelectElement>(
            ":scope .account-role-container select",
        )!;
        expect(select.disabled).toBe(false);
        expect([...select.options].map((option) => option.value)).toEqual([
            "600",
            "400",
            "300",
            "200",
        ]);
        select.value = "400";
        select.dispatchEvent(new Event("change", {bubbles: true}));
        await settle();
        expect(fetch_mock.mock.calls[0]![1]?.method).toBe("PATCH");
        expect(form_body(fetch_mock.mock.calls[0]![1])).toEqual({role: "400"});
    });

    it("keeps a member's role read-only", () => {
        const {container} = render_account({role: 400});
        expect(
            container.querySelector<HTMLSelectElement>(":scope .account-role-container select")!
                .disabled,
        ).toBe(true);
    });

    it("stops the only owner from changing role or deactivating", () => {
        const {container} = render_account({role: 100});
        expect(
            container.querySelector<HTMLSelectElement>(":scope .account-role-container select")!
                .disabled,
        ).toBe(true);
        expect(
            container.querySelector(".account-role-container")!.getAttribute("data-tooltip"),
        ).toMatch(/only organization owner/);
        expect(button(container, "Deactivate account").disabled).toBe(true);
    });

    it("lets the only user deactivate the organization instead", () => {
        const {container, update} = render_account({role: 100});
        expect(button(container, "Deactivate organization")).toBeUndefined();
        update((draft) => {
            for (const user of Object.values(draft.users)) {
                user.is_active = user.user_id === 11;
            }
        });
        button(container, "Deactivate organization").click();
        flush();
        expect(container.querySelector("dialog")!.textContent).toContain(
            "Are you sure you want to deactivate this organization?",
        );
    });

    it("lets an owner with another owner deactivate", () => {
        const {container} = render_account({role: 100, other_owner: true});
        expect(button(container, "Deactivate account").disabled).toBe(false);
    });

    it("hides the email edit button when email changes are disabled", () => {
        const {container} = render_account({
            role: 400,
            settings: {realm_email_changes_disabled: true},
        });
        expect(container.querySelector(".account-email-edit")).toBeNull();
    });

    it("links to two factor authentication where the server has it", () => {
        const app = render_account();
        const link = (): HTMLAnchorElement | null =>
            app.container.querySelector<HTMLAnchorElement>(":scope .account-two-factor a");
        expect(link()).toBeNull();
        app.update((draft) => {
            draft.page_params = {...draft.page_params, two_fa_enabled: true};
        });
        expect(link()!.getAttribute("href")).toBe("http://localhost:9991/account/two_factor/");
        expect(link()!.parentElement!.textContent).toBe("DisabledSetup");
        app.update((draft) => {
            draft.page_params = {...draft.page_params, two_fa_enabled_user: true};
        });
        expect(link()!.parentElement!.textContent).toBe("EnabledSetup");
    });

    it("hides the password button without email authentication", () => {
        const {container} = render_account({settings: {realm_email_auth_enabled: false}});
        expect(button(container, "Change your password")).toBeUndefined();
    });

    it("sends a confirmation email for a new address", async () => {
        const fetch_mock = stub_fetch_routes({"/json/settings": () => success_response({})});
        const {container, update} = render_account();
        container.querySelector<HTMLButtonElement>(".account-email-edit")!.click();
        flush();
        const submit_button = container.querySelector<HTMLButtonElement>(
            ":scope dialog button[type=submit]",
        )!;
        expect(submit_button.disabled).toBe(true);
        type(dialog_input(container), "iago2@zulip.com");
        expect(submit_button.disabled).toBe(false);
        await submit(container);
        expect(form_body(fetch_mock.mock.calls[0]![1])).toEqual({email: "iago2@zulip.com"});
        expect(container.querySelector("dialog")).toBeNull();
        expect(container.querySelector(".account-email-status")?.textContent).toContain(
            "iago2@zulip.com",
        );
        // It goes once they have confirmed it.
        update((state) => {
            state.settings_data["delivery_email"] = "new@zulip.com";
        });
        expect(container.querySelector(".account-email-status")).toBeNull();
    });

    it("checks a new password before it sends it", async () => {
        const fetch_mock = stub_fetch_routes({
            "/json/settings": () =>
                json_response(400, {result: "error", msg: "Wrong password!", code: "BAD_REQUEST"}),
        });
        const {container} = render_account();
        button(container, "Change your password").click();
        flush();
        const error = (): string | undefined =>
            container.querySelector(".dialog-error")?.textContent;
        await submit(container);
        expect(error()).toBe("Please enter your password.");
        type(dialog_input(container, 0), "old");
        await submit(container);
        expect(error()).toBe("Please choose a new password.");
        type(dialog_input(container, 1), "much too long a password");
        await submit(container);
        expect(error()).toBe("Maximum password length: 10 characters.");
        expect(fetch_mock).not.toHaveBeenCalled();
        await vi.dynamicImportSettled();
        flush();
        const strength = container.querySelector(":scope dialog [role=meter]")!;
        type(dialog_input(container, 1), "");
        expect(strength.getAttribute("aria-valuenow")).toBe("0");
        type(dialog_input(container, 1), "abc");
        expect(strength.getAttribute("aria-valuenow")).toBe("10");
        await submit(container);
        expect(error()).toBe("New password is too weak!");
        expect(fetch_mock).not.toHaveBeenCalled();
        type(dialog_input(container, 1), "vK9#qLw2!");
        expect(Number(strength.getAttribute("aria-valuenow"))).toBeGreaterThan(40);
        expect(strength.querySelector(".account-password-strength-bar-acceptable")).not.toBeNull();
        await submit(container);
        expect(form_body(fetch_mock.mock.calls[0]![1])).toEqual({
            old_password: "old",
            new_password: "vK9#qLw2!",
        });
        expect(error()).toBe("Wrong password!");
        button(container, "Cancel").click();
        flush();
        expect(container.querySelector("dialog")).toBeNull();
    });

    it("shows the API key after the password", async () => {
        const fetch_mock = stub_fetch_routes({
            "/json/fetch_api_key": () => success_response({api_key: "abc123", email: "iago"}),
        });
        const {container} = render_account();
        button(container, "Manage your API key").click();
        flush();
        type(dialog_input(container), "secret");
        await submit(container);
        expect(form_body(fetch_mock.mock.calls[0]![1])).toEqual({
            password: "secret",
        });
        expect(container.querySelector(".settings-copy-value")?.textContent).toBe("abc123");
        const download = container.querySelector<HTMLAnchorElement>(".account-download-zuliprc")!;
        expect(decodeURIComponent(download.href)).toContain("key=abc123");

        const regenerate_mock = stub_fetch_routes({
            "/api/v1/users/me/api_key/regenerate": () => success_response({api_key: "def456"}),
        });
        button(container, "Generate new API key").click();
        await settle();
        // The server takes only the old key for this.
        expect(new Headers(regenerate_mock.mock.calls[0]![1]!.headers).get("Authorization")).toBe(
            `Basic ${btoa("iago@zulip.com:abc123")}`,
        );
        expect(container.querySelector(".settings-copy-value")?.textContent).toBe("def456");
    });

    it("shows the API key at once without password authentication", async () => {
        stub_fetch_routes({
            "/json/fetch_api_key": () => success_response({api_key: "abc123", email: "iago"}),
        });
        const {container} = render_account({settings: {realm_password_auth_enabled: false}});
        button(container, "Manage your API key").click();
        await settle();
        expect(container.querySelector(".settings-copy-value")?.textContent).toBe("abc123");
    });

    it("logs out after deactivation", async () => {
        const fetch_mock = stub_fetch_routes({"/json/users/me": () => success_response({})});
        const {container, actions} = render_account();
        button(container, "Deactivate account").click();
        flush();
        await submit(container);
        expect(fetch_mock.mock.calls[0]![1]?.method).toBe("DELETE");
        expect(actions.calls).toEqual([["log_out"]]);
    });

    it("explains why the last user cannot deactivate", async () => {
        stub_fetch_routes({
            "/json/users/me": () =>
                json_response(400, {
                    result: "error",
                    msg: "Cannot deactivate the only user.",
                    code: "CANNOT_DEACTIVATE_LAST_USER",
                }),
        });
        const {container, actions} = render_account();
        button(container, "Deactivate account").click();
        flush();
        await submit(container);
        expect(container.querySelector(".dialog-error")?.textContent).toMatch(
            /^Error: Cannot deactivate the only user\./,
        );
        expect(container.querySelector(":scope .dialog-error a")?.getAttribute("href")).toBe(
            "#organization/organization-profile",
        );
        expect(actions.calls).toEqual([]);
    });
});
