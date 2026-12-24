import {flush} from "solid-js";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {PersonalBotsSection} from "../../../src/settings/sections/bots.tsx";
import {UserProfileOverlay} from "../../../src/user_profile/user_profile.tsx";
import {make_app_state} from "../../fixtures/app_state.ts";
import {make_user} from "../../fixtures/example_user.ts";
import {json_response, stub_fetch_routes, success_response} from "../../fixtures/fetch.ts";
import {stub_popover_api} from "../../fixtures/popover.ts";
import type {RenderedApp} from "../../fixtures/render_with_app.tsx";
import {render_with_app} from "../../fixtures/render_with_app.tsx";
import {choose_dropdown_option} from "../../fixtures/settings_dropdown.ts";
import {
    capture_link_clicks,
    cell_texts,
    click,
    select_value,
    settle,
    stub_dialogs,
    type_into,
} from "../../fixtures/settings_section.ts";

let rendered: RenderedApp | undefined;

beforeEach(() => {
    stub_dialogs();
    window.location.hash = "#settings/bots";
    stub_popover_api();
});

afterEach(async () => {
    // Closes a profile opened over the settings.
    window.location.hash = "";
    await settle();
    rendered?.dispose();
    rendered = undefined;
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

const can_create = {direct_members: [11], direct_subgroups: []};

function render_section(
    options: {role?: number; settings?: Record<string, unknown>} = {},
): RenderedApp {
    rendered = render_with_app(
        () => (
            <>
                <PersonalBotsSection />
                <UserProfileOverlay />
            </>
        ),
        {
            state: make_app_state({
                incoming_webhook_integrations: [
                    {
                        name: "sentry",
                        display_name: "Sentry",
                        all_event_types: null,
                        url_options: [],
                    },
                ],
                users: {
                    8: make_user({user_id: 8, full_name: "King Hamlet"}),
                    11: make_user({user_id: 11, full_name: "Iago", role: options.role ?? 400}),
                    30: make_user({
                        user_id: 30,
                        full_name: "Zed bot",
                        email: "zed-bot@zulip.com",
                        is_bot: true,
                        bot_type: 1,
                        bot_owner_id: 11,
                    }),
                    31: make_user({
                        user_id: 31,
                        full_name: "Alpha hook",
                        email: "alpha-bot@zulip.com",
                        is_bot: true,
                        bot_type: 3,
                        bot_owner_id: 11,
                    }),
                    32: make_user({
                        user_id: 32,
                        full_name: "Hamlet's bot",
                        email: "hb-bot@zulip.com",
                        is_bot: true,
                        bot_type: 2,
                        bot_owner_id: 8,
                    }),
                    33: make_user({
                        user_id: 33,
                        full_name: "Old bot",
                        email: "old-bot@zulip.com",
                        is_bot: true,
                        bot_type: 2,
                        bot_owner_id: 11,
                        is_active: false,
                    }),
                },
                settings_data: {
                    zulip_feature_level: 527,
                    realm_url: "http://localhost:9991",
                    realm_bot_domain: "zulip.com",
                    realm_can_create_bots_group: can_create,
                    realm_bots: [
                        {
                            user_id: 31,
                            services: [
                                {base_url: "https://example.com/hook", interface: 1, token: "tok"},
                            ],
                        },
                    ],
                    ...options.settings,
                },
            }),
        },
    );
    return rendered;
}

function button(root: ParentNode, text: string): HTMLButtonElement {
    return [...root.querySelectorAll("button")].find(
        (candidate) => candidate.textContent === text,
    )!;
}

// The tab is in the hash, which changes after a task.
async function choose_tab(root: HTMLElement, name: string): Promise<void> {
    click(
        [...root.querySelectorAll<HTMLButtonElement>("[role=tab]")].find(
            (tab) => tab.textContent === name,
        )!,
    );
    await new Promise((resolve) => {
        setTimeout(resolve, 0);
    });
    flush();
}

// The settings dialog, over the profile when one is open.
function dialog(): HTMLDialogElement {
    return document.querySelector("dialog:not(.user-profile)")!;
}

function profile(): HTMLDialogElement {
    return document.querySelector("dialog.user-profile")!;
}

// Opens the bot's Manage bot tab in its profile.
function manage(container: HTMLElement, name: string): void {
    const row = [...container.querySelectorAll<HTMLElement>(":scope tr")].find((element) =>
        element.textContent.includes(name),
    )!;
    click(row.querySelector<HTMLButtonElement>("button[aria-label='Manage bot']")!);
}

function form_body(fetch_mock: ReturnType<typeof stub_fetch_routes>, call: number): unknown {
    const body = fetch_mock.mock.calls[call]![1]!.body;
    return body instanceof FormData ? Object.fromEntries(body) : body;
}

function bot_names(container: HTMLElement): string[] {
    return [...container.querySelectorAll(":scope .person-cell .settings-user-pill-name")].map(
        (name) => name.textContent,
    );
}

describe("PersonalBotsSection", () => {
    it("lists the user's bots, or all, active or deactivated", async () => {
        const {container} = render_section();
        expect(bot_names(container)).toEqual(["Alpha hook", "Zed bot"]);
        expect(cell_texts(container, 3)).toEqual(["Iago", "Iago"]);
        expect(cell_texts(container, 4)).toEqual(["Outgoing webhook", "Generic bot"]);
        expect(container.querySelector("table")!.getAttribute("aria-label")).toBe("Your bots");

        await choose_tab(container, "All bots");
        expect(window.location.hash).toBe("#settings/bots/all-bots");
        expect(container.querySelector("table")!.getAttribute("aria-label")).toBe("All bots");
        expect(bot_names(container)).toEqual(["Alpha hook", "Hamlet's bot", "Zed bot"]);
        // A member may not act on another user's bot.
        expect(
            container.querySelectorAll(":scope tbody tr:nth-child(2) td:last-child button"),
        ).toHaveLength(0);

        click(container.querySelectorAll<HTMLButtonElement>(":scope th button")[3]!);
        expect(cell_texts(container, 3)).toEqual(["Iago", "Iago", "King Hamlet"]);
        click(container.querySelectorAll<HTMLButtonElement>(":scope th button")[4]!);
        expect(cell_texts(container, 4)).toEqual([
            "Generic bot",
            "Incoming webhook",
            "Outgoing webhook",
        ]);

        select_value(
            container.querySelector<HTMLSelectElement>(".settings-bots-status-select")!,
            "deactivated",
        );
        expect(bot_names(container)).toEqual(["Old bot"]);
        expect(container.querySelector("button[aria-label='Reactivate bot']")).not.toBeNull();

        type_into(container.querySelector<HTMLInputElement>(".settings-filter-input")!, "zzz");
        expect(container.querySelector(".settings-empty-state")!.textContent).toBe(
            "No bots match your current filter.",
        );
        await choose_tab(container, "Your bots");
        expect(window.location.hash).toBe("#settings/bots/your-bots");
        expect(container.querySelector(".settings-empty-state")!.textContent).toBe(
            "None of your bots match your current filter.",
        );
    });

    it("updates from realm_user events", () => {
        const {container, update} = render_section();
        update((draft) => {
            draft.users[30]!.full_name = "Renamed bot";
            draft.users[31]!.is_active = false;
        });
        expect(bot_names(container)).toEqual(["Alpha hook", "Renamed bot"]);
        expect(container.querySelectorAll(".settings-bot-row-inactive")).toHaveLength(1);
    });

    it("says what the user may create", () => {
        const none = render_section({settings: {realm_can_create_bots_group: undefined}});
        expect(none.container.querySelector(".settings-banner")!.textContent).toBe(
            "You do not have permission to create bots.",
        );
        expect(button(none.container, "Add a new bot")).toBeUndefined();
        none.dispose();

        const write_only = render_section({
            settings: {
                realm_can_create_bots_group: undefined,
                realm_can_create_write_only_bots_group: can_create,
            },
        });
        expect(write_only.container.querySelector(".settings-banner")!.textContent).toBe(
            "You can create bots that can only send messages.",
        );
        click(button(write_only.container, "Add a new bot"));
        expect(
            Array.from(dialog().querySelector("select")!.options, (option) => option.value),
        ).toEqual(["2"]);
    });

    it("adds a bot", async () => {
        const fetch_mock = stub_fetch_routes({"/json/bots": () => success_response({})});
        const {container} = render_section();
        expect(container.querySelector(".settings-banner")).toBeNull();
        click(button(container, "Add a new bot"));
        const submit = dialog().querySelector<HTMLButtonElement>("button[type=submit]")!;
        expect(submit.disabled).toBe(true);
        select_value(dialog().querySelector("select")!, "3");
        const inputs = dialog().querySelectorAll<HTMLInputElement>("input.settings-text-input");
        type_into(inputs[0]!, " Cookie Bot ");
        type_into(inputs[1]!, "bad name");
        type_into(inputs[2]!, "https://example.com/cookie");
        click(submit);
        await settle();
        expect(dialog().querySelector("[role=alert]")!.textContent).toBe(
            "Please only use characters that are valid in an email address",
        );
        expect(fetch_mock).not.toHaveBeenCalled();

        type_into(inputs[1]!, "cookie");
        click(submit);
        await settle();
        expect(fetch_mock.mock.calls[0]![1]!.method).toBe("POST");
        expect(form_body(fetch_mock, 0)).toEqual({
            bot_type: "3",
            full_name: "Cookie Bot",
            short_name: "cookie",
            payload_url: '"https://example.com/cookie"',
            interface_type: "1",
        });
        expect(container.querySelector("dialog")).toBeNull();
    });

    it("asks the owner of a demo organization for an email before adding a bot", () => {
        const {container} = render_section({role: 100, settings: {delivery_email: ""}});
        click(button(container, "Add a new bot"));
        expect(dialog().querySelector("fieldset")!.disabled).toBe(true);
        expect(dialog().querySelector(".settings-banner")!.textContent).toContain(
            "Add your email to access this feature.",
        );
    });

    it("opens the form to manage the bot in its profile", () => {
        const {container} = render_section();
        manage(container, "Alpha hook");
        expect(window.location.hash).toBe("#settings/bots");
        expect(profile().querySelector(".user-profile-name")?.textContent ?? "").toContain(
            "Alpha hook",
        );
        expect(profile().querySelector(":scope .user-profile-manage-section h3")!.textContent).toBe(
            "Manage bot",
        );
    });

    it("deactivates and reactivates a bot", async () => {
        const fetch_mock = stub_fetch_routes({
            "/json/bots/31": () => success_response({}),
            "/json/users/33/reactivate": () => success_response({}),
        });
        const {container} = render_section();
        click(container.querySelector<HTMLButtonElement>("button[aria-label='Deactivate bot']")!);
        expect(dialog().querySelector("h2")!.textContent).toBe("Deactivate Alpha hook?");
        click(dialog().querySelector<HTMLButtonElement>("button[type=submit]")!);
        await settle();
        expect(fetch_mock.mock.calls[0]![1]!.method).toBe("DELETE");

        select_value(
            container.querySelector<HTMLSelectElement>(".settings-bots-status-select")!,
            "deactivated",
        );
        click(container.querySelector<HTMLButtonElement>("button[aria-label='Reactivate bot']")!);
        expect(dialog().querySelector("strong")!.textContent).toBe("Old bot");
        click(dialog().querySelector<HTMLButtonElement>("button[type=submit]")!);
        await settle();
        expect(fetch_mock.mock.calls[1]![1]!.method).toBe("POST");
        expect(container.querySelector("dialog")).toBeNull();
    });

    it("shows, copies and regenerates the API key", async () => {
        const write_text = vi.fn(async () => {
            await Promise.resolve();
        });
        vi.stubGlobal("navigator", {clipboard: {writeText: write_text}});
        const fetch_mock = stub_fetch_routes({
            "/json/bots/31/api_key": () => success_response({api_key: "secret"}),
            "/json/bots/31/api_key/regenerate": () => success_response({api_key: "new"}),
        });
        const {container} = render_section();
        manage(container, "Alpha hook");
        click(button(profile(), "API key"));
        await settle();
        const input = dialog().querySelector<HTMLInputElement>(".copy-field-value")!;
        expect(input.value).toBe("secret");
        // Only Close, without Cancel.
        expect(dialog().querySelectorAll(":scope .dialog-footer button")).toHaveLength(1);

        click(dialog().querySelector<HTMLButtonElement>("button[aria-label='Copy API key']")!);
        await settle();
        expect(write_text).toHaveBeenCalledWith("secret");
        expect(dialog().querySelector(":scope .copy-field [role=status]")?.textContent).toBe(
            "Copied!",
        );

        click(
            dialog().querySelector<HTMLButtonElement>("button[aria-label='Generate new API key']")!,
        );
        expect(document.activeElement).toBe(button(dialog(), "Cancel"));
        click(button(dialog(), "Cancel"));
        expect(button(dialog(), "Generate new key")).toBeUndefined();
        expect(document.activeElement?.getAttribute("aria-label")).toBe("Generate new API key");
        click(
            dialog().querySelector<HTMLButtonElement>("button[aria-label='Generate new API key']")!,
        );
        click(button(dialog(), "Generate new key"));
        await settle();
        expect(fetch_mock.mock.calls.at(-1)![1]!.method).toBe("POST");
        expect(input.value).toBe("new");
    });

    it("says when the API key cannot be fetched or regenerated", async () => {
        stub_fetch_routes({
            "/json/bots/31/api_key": () =>
                json_response(400, {result: "error", msg: "No key", code: "BAD_REQUEST"}),
        });
        const {container} = render_section();
        manage(container, "Alpha hook");
        click(button(profile(), "API key"));
        await settle();
        expect(dialog().querySelector("[role=alert]")!.textContent).toBe("No key");
    });

    it("downloads the Botserver config of the user's outgoing webhooks", async () => {
        stub_fetch_routes({
            "/json/bots/31/api_key": () => success_response({api_key: "hook-key"}),
        });
        const links = capture_link_clicks();
        const {container, update} = render_section();
        const download = (): HTMLButtonElement | null =>
            container.querySelector("button[aria-label='Download botserverrc']");
        click(download()!);
        await settle();
        expect(links[0]!.download).toBe("botserverrc");
        expect(decodeURIComponent(links[0]!.href.split(",", 2)[1]!)).toBe(
            "[]\nemail=alpha-bot@zulip.com\nkey=hook-key\nsite=http://localhost:9991\ntoken=tok\n",
        );

        await choose_tab(container, "All bots");
        expect(download()).toBeNull();
        await choose_tab(container, "Your bots");
        expect(download()!.disabled).toBe(false);
        update((draft) => {
            draft.users[31]!.is_active = false;
        });
        expect(download()).toBeNull();
    });

    it("downloads a zuliprc, from realm_bots on old servers", async () => {
        const links = capture_link_clicks();
        const {container} = render_section({
            settings: {
                zulip_feature_level: 400,
                realm_bots: [{user_id: 30, api_key: "old-key"}],
            },
        });
        click(container.querySelector<HTMLButtonElement>("button[aria-label='Download zuliprc']")!);
        await settle();
        const link = links[0]!;
        expect(link.download).toBe("zuliprc");
        expect(decodeURIComponent(link.href.split(",", 2)[1]!)).toBe(
            "[api]\nemail=zed-bot@zulip.com\nkey=old-key\nsite=http://localhost:9991\n",
        );
    });

    it("copies an outgoing webhook's zuliprc with its token", async () => {
        const write_text = vi.fn(async () => {
            await Promise.resolve();
        });
        vi.stubGlobal("navigator", {clipboard: {writeText: write_text}});
        stub_fetch_routes({
            "/json/bots/31/api_key": () => success_response({api_key: "secret"}),
        });
        const {container} = render_section();
        manage(container, "Alpha hook");
        click(profile().querySelector<HTMLButtonElement>("button[aria-label='Copy zuliprc']")!);
        await settle();
        expect(write_text).toHaveBeenCalledWith(
            "[api]\nemail=alpha-bot@zulip.com\nkey=secret\nsite=http://localhost:9991\ntoken=tok\n",
        );
    });

    it("shows an error if the zuliprc cannot be made", async () => {
        stub_fetch_routes({
            "/json/bots/30/api_key": () =>
                json_response(400, {result: "error", msg: "No key", code: "BAD_REQUEST"}),
        });
        const {container} = render_section();
        click(container.querySelector<HTMLButtonElement>("button[aria-label='Download zuliprc']")!);
        await settle();
        expect(container.querySelector(".settings-banner")!.textContent).toBe("No key");
    });
    it("generates an integration URL with an incoming webhook's API key", async () => {
        stub_fetch_routes({
            "/json/bots/33/api_key": () => success_response({api_key: "hook-key"}),
        });
        const {container} = render_section();
        const generate = "button[aria-label='Generate URL for integration']";
        // Only for incoming webhooks: the active list has none.
        expect(container.querySelector(generate)).toBeNull();
        select_value(
            container.querySelector<HTMLSelectElement>(".settings-select")!,
            "deactivated",
        );
        click(container.querySelector<HTMLButtonElement>(generate)!);
        await settle();
        expect(dialog().textContent).toContain("Generate URL for an integration");
        choose_dropdown_option(
            dialog().querySelector<HTMLButtonElement>(".settings-dropdown-button")!,
            "Sentry",
        );
        expect(dialog().textContent).toContain("/api/v1/external/sentry?api_key=hook-key");
    });

    it("offers the integration URL only to who may manage the bot", async () => {
        const {container} = render_section();
        await choose_tab(container, "All bots");
        const generate = "button[aria-label='Generate URL for integration']";
        expect(container.querySelector(generate)).toBeNull();
        rendered!.dispose();
        const admin = render_section({role: 200});
        await choose_tab(admin.container, "All bots");
        expect(admin.container.querySelectorAll(generate)).toHaveLength(1);
    });
});
