import type {JSX} from "@solidjs/web";
import {createSignal, flush} from "solid-js";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {AvatarPicker} from "../../../src/settings/controls/avatar_picker.tsx";
import {OrganizationBotsSection} from "../../../src/settings/sections/bots.tsx";
import type {AppState} from "../../../src/state/types.ts";
import {UserProfileOverlay} from "../../../src/user_profile/user_profile.tsx";
import {make_app_state} from "../../fixtures/app_state.ts";
import {make_user} from "../../fixtures/example_user.ts";
import {json_response, stub_fetch_routes, success_response} from "../../fixtures/fetch.ts";
import {stub_popover_api} from "../../fixtures/popover.ts";
import type {RenderedApp} from "../../fixtures/render_with_app.tsx";
import {render_with_app} from "../../fixtures/render_with_app.tsx";
import {choose_dropdown_option} from "../../fixtures/settings_dropdown.ts";

let rendered: RenderedApp | undefined;

beforeEach(() => {
    stub_popover_api();
    Element.prototype.scrollIntoView = vi.fn();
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
                is_system_bot: true,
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
        ...fields,
    });
}

function AvatarPickerForm(): JSX.Element {
    const [file, set_file] = createSignal<File | undefined>(undefined);
    return <AvatarPicker file={file()} on_change={set_file} upload_label="Upload avatar" />;
}

function row(container: HTMLElement, name: string): HTMLElement {
    return [...container.querySelectorAll<HTMLElement>(":scope tbody tr")].find((element) =>
        element.textContent.includes(name),
    )!;
}

// Opens the bot's row, and returns the row of its details.
function open_row(container: HTMLElement, name: string): HTMLElement {
    row(container, name).querySelector<HTMLButtonElement>("button[aria-expanded]")!.click();
    flush();
    return container.querySelector<HTMLElement>(".settings-bot-details-row")!;
}

function button(root: HTMLElement, label: string): HTMLButtonElement | undefined {
    return [...root.querySelectorAll("button")].find(
        (element) => element.textContent === label || element.ariaLabel === label,
    );
}

function button_labels(root: HTMLElement): string[] {
    return Array.from(root.querySelectorAll("button"), (element) => element.textContent);
}

const key_routes = {
    "/json/bots/30/api_key": (): Response => success_response({api_key: "SECRET"}),
};

describe("OrganizationBotsSection", () => {
    it("lists all active bots with their owners and types", () => {
        rendered = render_with_app(() => <OrganizationBotsSection />, {state: bots_state()});
        const container = rendered.container;
        const rows = [...container.querySelectorAll(":scope tbody tr")];
        expect(
            rows.map((element) => element.querySelector(".settings-user-pill-name")!.textContent),
        ).toEqual(["Commit Bot", "Hook Bot", "Notification Bot"]);
        const {email} = rendered.state.users[31]!;
        expect(row(container, "Hook Bot").querySelector(".rich-row-detail")!.textContent).toBe(
            email,
        );
        expect(row(container, "Notification Bot").textContent).toContain("No owner");
        expect(row(container, "Hook Bot").textContent).toContain("King Hamlet");
        expect(row(container, "Hook Bot").textContent).toContain("Incoming webhook");
    });

    it("filters by status and text, and shows your bots", async () => {
        rendered = render_with_app(() => <OrganizationBotsSection />, {state: bots_state()});
        const container = rendered.container;
        const status = container.querySelector<HTMLSelectElement>(
            "select[aria-label='Filter by status']",
        )!;
        status.value = "deactivated";
        status.dispatchEvent(new Event("change", {bubbles: true}));
        flush();
        expect(container.querySelectorAll(":scope tbody tr")).toHaveLength(1);
        expect(container.textContent).toContain("Old Bot");
        rendered.update((draft) => {
            draft.users[32]!.is_bot = false;
        });
        expect(container.textContent).toContain("No bots match your current filter.");
        rendered.update((draft) => {
            draft.users[32]!.is_bot = true;
        });
        status.value = "active";
        status.dispatchEvent(new Event("change", {bubbles: true}));
        flush();

        const filter = container.querySelector<HTMLInputElement>(".settings-filter-input")!;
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

    it("opens one row at a time to what the user may do with the bot", async () => {
        stub_fetch_routes(key_routes);
        rendered = render_with_app(() => <OrganizationBotsSection />, {state: bots_state()});
        const {container} = rendered;
        const own = open_row(container, "Commit Bot");
        await settle();
        expect(own.querySelector(".bot-key-hidden")).not.toBeNull();
        expect(button_labels(own).filter((label) => label !== "")).toEqual([
            "New key",
            "Download zuliprc",
            "Edit",
            "Deactivate",
        ]);

        // An administrator manages the bots of others, without their keys.
        const others = open_row(container, "Hook Bot");
        expect(own.isConnected).toBe(false);
        expect(others.querySelector(".copy-field")).toBeNull();
        expect(button_labels(others)).toEqual([
            "Generate URL for integration",
            "Edit",
            "Deactivate",
        ]);

        const system = open_row(container, "Notification Bot");
        expect(system.textContent).toContain("This bot cannot be managed.");
        expect(button_labels(system)).toEqual(["View profile"]);

        // The row can be pressed anywhere, but its owner opens a card.
        row(container, "Notification Bot").click();
        flush();
        expect(container.querySelector(".settings-bot-details-row")).toBeNull();
        button(row(container, "Hook Bot"), "King Hamlet")!.click();
        flush();
        expect(container.querySelector(".settings-bot-details-row")).toBeNull();
    });

    it("lets members manage only their own bots", () => {
        stub_fetch_routes({
            "/json/bots/31/api_key": () => success_response({api_key: "HOOKKEY"}),
        });
        rendered = render_with_app(() => <OrganizationBotsSection />, {
            state: bots_state({current_user_id: 8}),
        });
        const others = open_row(rendered.container, "Commit Bot");
        expect(button_labels(others)).toEqual(["View profile"]);
        button(others, "View profile")!.click();
        rendered.update((draft) => {
            draft.users[30]!.is_active = false;
        });
        const details = rendered.container.querySelector<HTMLElement>(".settings-bot-details-row")!;
        expect(button_labels(details)).toEqual(["View profile"]);
        expect(button(open_row(rendered.container, "Hook Bot"), "Edit")).toBeDefined();
    });

    it("shows the key when asked to, and replaces it after a question", async () => {
        let response = (): Response =>
            json_response(400, {result: "error", msg: "Try later", code: "BAD_REQUEST"});
        stub_fetch_routes({
            ...key_routes,
            "/json/bots/30/api_key/regenerate": () => response(),
        });
        rendered = render_with_app(() => <OrganizationBotsSection />, {state: bots_state()});
        const details = open_row(rendered.container, "Commit Bot");
        expect(button(details, "New key")!.disabled).toBe(true);
        await settle();
        expect(details.textContent).not.toContain("SECRET");
        button(details, "Show API key")!.click();
        flush();
        expect(details.querySelector("code")!.textContent).toBe("SECRET");
        button(details, "Hide API key")!.click();
        flush();
        expect(details.textContent).not.toContain("SECRET");

        button(details, "New key")!.click();
        flush();
        expect(details.textContent).toContain("This invalidates the current API key.");
        expect(document.activeElement).toBe(button(details, "Cancel"));
        button(details, "Cancel")!.click();
        flush();
        expect(document.activeElement).toBe(button(details, "New key"));

        button(details, "New key")!.click();
        flush();
        button(details, "Generate new key")!.click();
        await settle();
        expect(details.querySelector("[role=alert]")!.textContent).toBe(
            "Failed to generate new API key: Try later",
        );
        response = () => success_response({api_key: "NEWKEY"});
        button(details, "New key")!.click();
        flush();
        button(details, "Generate new key")!.click();
        await settle();
        expect(details.querySelector("[role=alert]")).toBeNull();
        button(details, "Show API key")!.click();
        flush();
        expect(details.querySelector("code")!.textContent).toBe("NEWKEY");
    });

    it("fetches the key again after that failed", async () => {
        let response = (): Response =>
            json_response(400, {result: "error", msg: "Try later", code: "BAD_REQUEST"});
        stub_fetch_routes({"/json/bots/30/api_key": () => response()});
        rendered = render_with_app(() => <OrganizationBotsSection />, {state: bots_state()});
        const details = open_row(rendered.container, "Commit Bot");
        await settle();
        expect(details.querySelector("[role=alert]")!.textContent).toBe("Try later");
        expect(button(details, "New key")).toBeUndefined();
        const retry = button(details, "Retry")!;
        retry.focus();
        retry.click();
        flush();
        expect(retry.ariaDisabled).toBe("true");
        await settle();
        expect(retry.isConnected).toBe(true);

        response = () => success_response({api_key: "SECRET"});
        retry.click();
        await settle();
        expect(details.querySelector("[role=alert]")).toBeNull();
        expect(button(details, "New key")!.disabled).toBe(false);
        expect(document.activeElement).toBe(button(details, "Show API key"));
    });

    it("edits a bot's owner in the profile's form", async () => {
        const fetch_mock = stub_fetch_routes({
            "/json/bots/31": () => success_response({}),
        });
        rendered = render_with_app(
            () => (
                <>
                    <OrganizationBotsSection />
                    <UserProfileOverlay />
                </>
            ),
            {state: bots_state()},
        );
        button(open_row(rendered.container, "Hook Bot"), "Edit")!.click();
        flush();
        // The profile opens over the settings, which keep their hash.
        expect(window.location.hash).toBe("#organization/bots");
        const dialog = document.querySelector("dialog.user-profile")!;
        expect(dialog.querySelector(":scope .user-profile-manage-section h3")!.textContent).toBe(
            "Manage bot",
        );
        const owner = dialog.querySelector<HTMLButtonElement>(".settings-dropdown-button")!;
        expect(owner.textContent).toBe("King Hamlet");
        choose_dropdown_option(owner, "Iago");
        flush();
        dialog.querySelector<HTMLButtonElement>("button[type=submit]")!.click();
        await settle();
        const [url, init] = fetch_mock.mock.calls[0]!;
        expect(url).toBe("/json/bots/31");
        expect(init!.method).toBe("PATCH");
        const body = init!.body;
        expect(body instanceof FormData ? Object.fromEntries(body) : body).toEqual({
            bot_owner_id: "11",
        });
    });

    it("deactivates a bot after a confirmation", async () => {
        const fetch_mock = stub_fetch_routes({
            ...key_routes,
            "/json/bots/30": () => success_response({}),
        });
        rendered = render_with_app(() => <OrganizationBotsSection />, {state: bots_state()});
        button(open_row(rendered.container, "Commit Bot"), "Deactivate")!.click();
        flush();
        const dialog = rendered.container.querySelector("dialog")!;
        expect(dialog.textContent).toContain("Deactivate Commit Bot?");
        dialog.querySelector<HTMLButtonElement>("button[type=submit]")!.click();
        await settle();
        expect(fetch_mock).toHaveBeenCalledWith(
            "/json/bots/30",
            expect.objectContaining({method: "DELETE"}),
        );
    });

    it("keeps a deactivated bot listed until another list is chosen", () => {
        rendered = render_with_app(() => <OrganizationBotsSection />, {state: bots_state()});
        const container = rendered.container;
        rendered.update((draft) => {
            draft.users[30]!.is_active = false;
        });
        const details = open_row(container, "Commit Bot");
        expect(details.textContent).toContain("Deactivated");
        expect(button_labels(details)).toEqual(["Reactivate", "Edit"]);

        const status = container.querySelector<HTMLSelectElement>(
            "select[aria-label='Filter by status']",
        )!;
        for (const value of ["deactivated", "active"]) {
            status.value = value;
            status.dispatchEvent(new Event("change", {bubbles: true}));
            flush();
        }
        expect(container.textContent).not.toContain("Commit Bot");
        expect(container.textContent).toContain("Hook Bot");
    });

    it("closes only the question about a new API key on Esc", async () => {
        const answer = Promise.withResolvers<Response>();
        stub_fetch_routes({
            ...key_routes,
            "/json/bots/30/api_key/regenerate": async () => answer.promise,
        });
        rendered = render_with_app(
            () => (
                <div role="dialog">
                    <OrganizationBotsSection />
                </div>
            ),
            {state: bots_state()},
        );
        const details = open_row(rendered.container, "Commit Bot");
        await vi.waitFor(() => {
            flush();
            expect(button(details, "New key")!.disabled).toBe(false);
        });
        // Whether something took the key, before it closes the settings.
        const press_esc = (): boolean => {
            const event = new KeyboardEvent("keydown", {
                key: "Escape",
                bubbles: true,
                cancelable: true,
            });
            document.activeElement!.dispatchEvent(event);
            flush();
            return event.defaultPrevented;
        };
        button(details, "New key")!.click();
        flush();
        expect(document.activeElement).toBe(button(details, "Cancel"));
        expect(press_esc()).toBe(true);
        expect(details.textContent).not.toContain("Generate a new API key?");
        expect(document.activeElement).toBe(button(details, "New key"));
        expect(press_esc()).toBe(false);

        // The question stays while the new key is on its way.
        button(details, "New key")!.click();
        flush();
        button(details, "Generate new key")!.click();
        flush();
        expect(press_esc()).toBe(true);
        expect(details.textContent).toContain("Generate a new API key?");
        answer.resolve(success_response({api_key: "new-key"}));
        await vi.waitFor(() => {
            flush();
            expect(details.textContent).not.toContain("Generate a new API key?");
        });
    });

    it("downloads a zuliprc with the bot's API key", async () => {
        stub_fetch_routes(key_routes);
        const links: HTMLAnchorElement[] = [];
        const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
            this: HTMLAnchorElement,
        ) {
            links.push(this);
        });
        rendered = render_with_app(() => <OrganizationBotsSection />, {state: bots_state()});
        button(open_row(rendered.container, "Commit Bot"), "Download zuliprc")!.click();
        await settle();
        expect(links).toHaveLength(1);
        const link = links[0]!;
        expect(link.download).toBe("zuliprc");
        expect(decodeURIComponent(link.href)).toContain("key=SECRET");
        click.mockRestore();
    });
    it("generates an integration URL for an incoming webhook bot", async () => {
        stub_fetch_routes({
            "/json/bots/31/api_key": () => success_response({api_key: "HOOKKEY"}),
        });
        rendered = render_with_app(() => <OrganizationBotsSection />, {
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
        const details = open_row(rendered.container, "Hook Bot");
        button(details, "Generate URL for integration")!.click();
        await settle();
        const dialog = rendered.container.querySelector("dialog")!;
        expect(dialog.textContent).toContain("Generate URL for an integration");
        choose_dropdown_option(
            dialog.querySelector<HTMLButtonElement>(".settings-dropdown-button")!,
            "Sentry",
        );
        expect(dialog.textContent).toContain("/api/v1/external/sentry?api_key=HOOKKEY");
    });
});

describe("OrganizationBotsSection's add button", () => {
    it("adds a bot when the user may create bots", () => {
        const button = (container: HTMLElement): HTMLButtonElement | undefined =>
            [...container.querySelectorAll<HTMLButtonElement>("button")].find(
                (element) => element.textContent === "Add a new bot",
            );
        rendered = render_with_app(() => <OrganizationBotsSection />, {state: bots_state()});
        expect(button(rendered.container)).toBeUndefined();
        rendered.dispose();

        rendered = render_with_app(() => <OrganizationBotsSection />, {
            state: bots_state({
                settings_data: {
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

    it("adds one of the server's embedded bots, with its configuration", async () => {
        const fetch_mock = stub_fetch_routes({"/json/bots": () => success_response({})});
        const state = bots_state({
            settings_data: {
                realm_can_create_bots_group: {direct_members: [11], direct_subgroups: []},
                realm_embedded_bots: [
                    {name: "converter", config: {}},
                    {name: "giphy", config: {key: "12345678"}},
                ],
            },
        });
        state.page_params = {...state.page_params, embedded_bots_enabled: true};
        state.users[11]!.delivery_email = "iago@zulip.com";
        rendered = render_with_app(() => <OrganizationBotsSection />, {state});
        [...rendered.container.querySelectorAll<HTMLButtonElement>("button")]
            .find((element) => element.textContent === "Add a new bot")!
            .click();
        flush();
        const dialog = document.querySelector<HTMLDialogElement>("dialog[open]")!;
        const field = (label: string): HTMLInputElement | HTMLSelectElement | undefined => {
            const element = [...dialog.querySelectorAll("label")].find(
                ({textContent}) => textContent === label,
            );
            return element === undefined
                ? undefined
                : dialog.querySelector<HTMLInputElement | HTMLSelectElement>(
                      `:scope #${CSS.escape(element.htmlFor)}`,
                  )!;
        };
        const fill = (label: string, value: string): void => {
            const control = field(label)!;
            control.value = value;
            control.dispatchEvent(
                new Event(control instanceof HTMLSelectElement ? "change" : "input", {
                    bubbles: true,
                }),
            );
            flush();
        };
        expect(field("Bot")).toBeUndefined();
        fill("Bot type", "4");
        expect(field("Bot")!.value).toBe("converter");
        expect(field("key")).toBeUndefined();
        fill("Bot", "giphy");
        expect(field("key")!.getAttribute("placeholder")).toBe("12345678");
        fill("key", "abc");
        fill("Name", "GIF Bot");
        fill("Bot email (a-z, 0-9, and dashes only)", "gif");
        [...dialog.querySelectorAll("button")]
            .find(({textContent}) => textContent === "Add")!
            .click();
        await settle();
        const body = fetch_mock.mock.calls[0]![1]!.body;
        if (!(body instanceof FormData)) {
            throw new TypeError("The request has no form data");
        }
        expect(Object.fromEntries(body)).toEqual({
            bot_type: "4",
            full_name: "GIF Bot",
            short_name: "gif",
            service_name: "giphy",
            config_data: '{"key":"abc"}',
        });
    });
    it("checks the avatar, and gives way to it until it is cleared", () => {
        rendered = render_with_app(() => <AvatarPickerForm />);
        const {container} = rendered;
        vi.stubGlobal("URL", {
            ...URL,
            createObjectURL: () => "blob:avatar",
            revokeObjectURL: vi.fn(),
        });
        const input = container.querySelector<HTMLInputElement>("input[type=file]")!;
        const buttons = (): (string | null)[] =>
            [...container.querySelectorAll("button")].map((button) => button.textContent);
        const error = (): string | null | undefined =>
            container.querySelector("[role=alert]")?.textContent;
        function choose(file: File): void {
            Object.defineProperty(input, "files", {value: [file], configurable: true});
            input.dispatchEvent(new Event("change", {bubbles: true}));
            flush();
        }
        expect(buttons()).toEqual(["Upload avatar"]);

        choose(new File(["x"], "notes.txt", {type: "text/plain"}));
        expect(error()).toBe("File type is not supported.");
        const large_file = new File(["x"], "large.png", {type: "image/png"});
        Object.defineProperty(large_file, "size", {value: 5 * 1024 * 1024 + 1});
        choose(large_file);
        expect(error()).toBe("File size must be at most 5 MiB.");
        expect(buttons()).toEqual(["Upload avatar"]);

        choose(new File(["x"], "avatar.png", {type: "image/png"}));
        expect(error()).toBeUndefined();
        expect(container.textContent).toContain("avatar.png");
        expect(container.querySelector("img")!.getAttribute("src")).toBe("blob:avatar");
        expect(buttons()).toEqual(["Clear avatar"]);

        container.querySelector("button")!.click();
        flush();
        expect(container.querySelector("img")).toBeNull();
        expect(buttons()).toEqual(["Upload avatar"]);
    });
});
