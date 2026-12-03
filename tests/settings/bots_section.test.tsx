import {flush} from "solid-js";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {BotsSection, zuliprc_content} from "../../src/settings/sections/bots.tsx";
import type {AppState} from "../../src/state/types.ts";
import {UserProfileOverlay} from "../../src/user_profile/user_profile.tsx";
import {make_app_state, make_user} from "../fixtures/app_state.ts";
import {stub_fetch_routes, success_response} from "../fixtures/fetch.ts";
import {stub_popover_api} from "../fixtures/popover.ts";
import type {RenderedApp} from "../fixtures/render_with_app.tsx";
import {render_with_app} from "../fixtures/render_with_app.tsx";
import {choose_dropdown_option} from "../fixtures/settings_dropdown.ts";

let rendered: RenderedApp | undefined;

beforeEach(() => {
    stub_popover_api();
    HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) {
        this.open = true;
    });
    HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) {
        this.open = false;
    });
    window.location.hash = "#organization/bots";
});

afterEach(async () => {
    // Closes a profile opened over the settings.
    window.location.hash = "";
    await settle();
    rendered?.dispose();
    rendered = undefined;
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

function bots_state(fields: Partial<AppState> = {}): AppState {
    return make_app_state({
        current_user_id: 11,
        users: {
            8: make_user({user_id: 8, full_name: "King Hamlet"}),
            11: make_user({user_id: 11, full_name: "Iago", role: 200}),
            1: make_user({
                user_id: 1,
                full_name: "Notification Bot",
                email: "notification-bot@zulip.com",
                is_bot: true,
                bot_type: 1,
            }),
            30: make_user({
                user_id: 30,
                full_name: "Commit Bot",
                email: "commit-bot@zulip.com",
                is_bot: true,
                bot_type: 1,
                bot_owner_id: 11,
            }),
            31: make_user({
                user_id: 31,
                full_name: "Hook Bot",
                email: "hook-bot@zulip.com",
                is_bot: true,
                bot_type: 2,
                bot_owner_id: 8,
            }),
            32: make_user({
                user_id: 32,
                full_name: "Old Bot",
                is_bot: true,
                is_active: false,
                bot_owner_id: 8,
            }),
        },
        settings_data: {cross_realm_bots: [{user_id: 1}]},
        ...fields,
    });
}

function row(container: HTMLElement, name: string): HTMLElement {
    return [...container.querySelectorAll<HTMLElement>(":scope tbody tr")].find((element) =>
        element.textContent.includes(name),
    )!;
}

describe("zuliprc_content", () => {
    it("writes a bot's zuliprc", () => {
        expect(zuliprc_content("bot@zulip.com", "KEY", "http://localhost:9991")).toBe(
            "[api]\nemail=bot@zulip.com\nkey=KEY\nsite=http://localhost:9991\n",
        );
    });
});

describe("BotsSection", () => {
    it("lists all active bots with their owners and types", () => {
        rendered = render_with_app(() => <BotsSection />, {state: bots_state()});
        const container = rendered.container;
        const rows = [...container.querySelectorAll(":scope tbody tr")];
        expect(rows.map((element) => element.querySelector("td")!.textContent)).toEqual([
            "Commit Bot",
            "Hook Bot",
            "Notification Bot",
        ]);
        expect(row(container, "Notification Bot").textContent).toContain("No owner");
        expect(row(container, "Hook Bot").textContent).toContain("King Hamlet");
        expect(row(container, "Hook Bot").textContent).toContain("Incoming webhook");
        // System bots cannot be managed.
        const system_manage = row(container, "Notification Bot").querySelector<HTMLButtonElement>(
            "[aria-label='Manage bot']",
        )!;
        expect(system_manage.disabled).toBe(true);
        expect(system_manage.parentElement!.dataset["tooltip"]).toBe("This bot cannot be managed.");
        // Only the owner downloads the zuliprc of a generic bot.
        expect(
            row(container, "Commit Bot").querySelector("[aria-label='Download zuliprc']"),
        ).not.toBeNull();
        expect(
            row(container, "Hook Bot").querySelector("[aria-label='Download zuliprc']"),
        ).toBeNull();
    });

    it("filters by status and text, and shows your bots", async () => {
        rendered = render_with_app(() => <BotsSection />, {state: bots_state()});
        const container = rendered.container;
        const status = container.querySelector<HTMLSelectElement>(
            "select[aria-label='Filter by status']",
        )!;
        status.value = "deactivated";
        status.dispatchEvent(new Event("change", {bubbles: true}));
        flush();
        expect(container.querySelectorAll(":scope tbody tr")).toHaveLength(1);
        expect(container.textContent).toContain("Old Bot");
        status.value = "active";
        status.dispatchEvent(new Event("change", {bubbles: true}));
        flush();

        const filter = container.querySelector<HTMLInputElement>("input[type=search]")!;
        filter.value = "hook-bot@";
        filter.dispatchEvent(new Event("input", {bubbles: true}));
        flush();
        expect(container.querySelectorAll(":scope tbody tr")).toHaveLength(1);
        filter.value = "zzz";
        filter.dispatchEvent(new Event("input", {bubbles: true}));
        flush();
        expect(container.textContent).toContain("No bots match your current filter.");
        filter.value = "";
        filter.dispatchEvent(new Event("input", {bubbles: true}));
        flush();

        [...container.querySelectorAll<HTMLButtonElement>("[role=tab]")][1]!.click();
        await settle();
        expect(window.location.hash).toBe("#organization/bots/your-bots");
        expect(container.querySelectorAll(":scope tbody tr")).toHaveLength(1);
        expect(container.textContent).toContain("Commit Bot");
    });

    it("lets members manage only their own bots", () => {
        rendered = render_with_app(() => <BotsSection />, {
            state: bots_state({current_user_id: 8}),
        });
        expect(
            row(rendered.container, "Commit Bot").querySelector("[aria-label='Manage bot']"),
        ).toBeNull();
        expect(
            row(rendered.container, "Hook Bot").querySelector("[aria-label='Manage bot']"),
        ).not.toBeNull();
    });

    it("edits a bot's owner in the profile's Manage bot tab", async () => {
        const fetch_mock = stub_fetch_routes({
            "/api/v1/bots/31": () => success_response({}),
        });
        rendered = render_with_app(
            () => (
                <>
                    <BotsSection />
                    <UserProfileOverlay />
                </>
            ),
            {state: bots_state()},
        );
        row(rendered.container, "Hook Bot")
            .querySelector<HTMLButtonElement>("[aria-label='Manage bot']")!
            .click();
        flush();
        // The profile opens over the settings, which keep their hash.
        expect(window.location.hash).toBe("#organization/bots");
        const dialog = document.querySelector("dialog.user-profile")!;
        expect(dialog.querySelector(".user-profile-tab[aria-selected='true']")!.textContent).toBe(
            "Manage bot",
        );
        const owner = dialog.querySelector<HTMLButtonElement>(".settings-dropdown-button")!;
        expect(owner.textContent).toBe("King Hamlet");
        choose_dropdown_option(owner, "Iago");
        flush();
        dialog.querySelector<HTMLButtonElement>("button[type=submit]")!.click();
        await settle();
        const [url, init] = fetch_mock.mock.calls[0]!;
        expect(url).toBe("/api/v1/bots/31");
        expect(init!.method).toBe("PATCH");
        const body = init!.body;
        expect(body instanceof FormData ? Object.fromEntries(body) : body).toEqual({
            bot_owner_id: "11",
        });
    });

    it("deactivates a bot after a confirmation", async () => {
        const fetch_mock = stub_fetch_routes({
            "/api/v1/bots/30": () => success_response({}),
        });
        rendered = render_with_app(() => <BotsSection />, {state: bots_state()});
        row(rendered.container, "Commit Bot")
            .querySelector<HTMLButtonElement>("[aria-label=Deactivate]")!
            .click();
        flush();
        const dialog = rendered.container.querySelector("dialog")!;
        expect(dialog.textContent).toContain("Deactivate Commit Bot?");
        dialog.querySelector<HTMLButtonElement>("button[type=submit]")!.click();
        await settle();
        expect(fetch_mock).toHaveBeenCalledWith(
            "/api/v1/bots/30",
            expect.objectContaining({method: "DELETE"}),
        );
    });

    it("downloads a zuliprc with the bot's API key", async () => {
        stub_fetch_routes({
            "/api/v1/bots/30/api_key": () => success_response({api_key: "SECRET"}),
        });
        const links: HTMLAnchorElement[] = [];
        const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
            this: HTMLAnchorElement,
        ) {
            links.push(this);
        });
        rendered = render_with_app(() => <BotsSection />, {state: bots_state()});
        row(rendered.container, "Commit Bot")
            .querySelector<HTMLButtonElement>("[aria-label='Download zuliprc']")!
            .click();
        await settle();
        expect(links).toHaveLength(1);
        const link = links[0]!;
        expect(link.download).toBe("zuliprc");
        expect(decodeURIComponent(link.href)).toContain("key=SECRET");
        click.mockRestore();
    });
    it("generates an integration URL for an incoming webhook bot", async () => {
        stub_fetch_routes({
            "/api/v1/bots/31/api_key": () => success_response({api_key: "HOOKKEY"}),
        });
        rendered = render_with_app(() => <BotsSection />, {
            state: bots_state({
                incoming_webhook_integrations: [
                    {
                        name: "sentry",
                        display_name: "Sentry",
                        all_event_types: null,
                        url_options: [],
                    },
                ],
            }),
        });
        const generate = "[aria-label='Generate URL for integration']";
        expect(row(rendered.container, "Commit Bot").querySelector(generate)).toBeNull();
        row(rendered.container, "Hook Bot").querySelector<HTMLButtonElement>(generate)!.click();
        await settle();
        const dialog = rendered.container.querySelector("dialog")!;
        expect(dialog.textContent).toContain("Generate URL for an integration");
        const integration = dialog.querySelector("select")!;
        integration.value = "sentry";
        integration.dispatchEvent(new Event("change", {bubbles: true}));
        flush();
        expect(dialog.textContent).toContain("/api/v1/external/sentry?api_key=HOOKKEY");
    });
});

describe("BotsSection's add button", () => {
    it("adds a bot when the user may create bots", () => {
        const button = (container: HTMLElement): HTMLButtonElement | undefined =>
            [...container.querySelectorAll<HTMLButtonElement>("button")].find(
                (element) => element.textContent === "Add a new bot",
            );
        rendered = render_with_app(() => <BotsSection />, {state: bots_state()});
        expect(button(rendered.container)).toBeUndefined();
        rendered.dispose();

        rendered = render_with_app(() => <BotsSection />, {
            state: bots_state({
                settings_data: {
                    cross_realm_bots: [{user_id: 1}],
                    realm_can_create_write_only_bots_group: {
                        direct_members: [11],
                        direct_subgroups: [],
                    },
                },
            }),
        });
        button(rendered.container)!.click();
        flush();
        const dialog = document.querySelector<HTMLDialogElement>("dialog[open]")!;
        expect(
            Array.from(dialog.querySelector("select")!.options, (option) => option.value),
        ).toEqual(["2"]);
    });
});
