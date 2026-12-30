import {flush} from "solid-js";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import type {PageParams} from "../../src/api/server_page.ts";
import {default_page_params} from "../../src/api/server_page.ts";
import {
    close_convert_dialog,
    is_convert_dialog_open,
} from "../../src/demo_organizations/demo_organization.ts";
import {info_overlay} from "../../src/help/info_overlay_state.ts";
import {close_invite_dialog, is_invite_dialog_open} from "../../src/invite/invite_state.ts";
import {GearMenu, HelpMenu} from "../../src/layout/navbar_menus.tsx";
import {SelectLanguageDialog} from "../../src/layout/select_language_dialog.tsx";
import {make_app_state} from "../fixtures/app_state.ts";
import {press_esc_in_dialog, stub_dialog_api} from "../fixtures/dialog.ts";
import {stub_fetch_routes, success_response} from "../fixtures/fetch.ts";
import {is_popover_open, stub_popover_api} from "../fixtures/popover.ts";
import type {RenderedApp} from "../fixtures/render_with_app.tsx";
import {render_with_app} from "../fixtures/render_with_app.tsx";

let rendered: RenderedApp | undefined;

beforeEach(() => {
    stub_popover_api();
});

afterEach(() => {
    rendered?.dispose();
    rendered = undefined;
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

function open_menu(app: RenderedApp, menu_class: string): HTMLElement {
    const menu = app.container.querySelector<HTMLElement>(`.${menu_class}`)!;
    menu.showPopover();
    flush();
    return menu;
}

function links(menu: HTMLElement): {label: string | null; href: string | null}[] {
    return [...menu.querySelectorAll<HTMLAnchorElement>("a.navbar-menu-item")].map((link) => {
        // Server pages open in a new tab, without access to this one;
        // the client's own views open in this one.
        const is_server_page = !link.getAttribute("href")!.startsWith("#");
        expect(link.target).toBe(is_server_page ? "_blank" : "");
        expect(link.rel).toBe(is_server_page ? "noopener noreferrer" : "");
        return {label: link.textContent, href: link.getAttribute("href")};
    });
}

describe("HelpMenu", () => {
    it("links to the server's help center", () => {
        rendered = render_with_app(() => <HelpMenu />);
        const button = rendered.container.querySelector(".help-menu-button")!;
        expect(button.getAttribute("aria-label")).toBe("Help menu");
        const menu = open_menu(rendered, "help-menu");
        expect(links(menu)).toEqual([{label: "Help center", href: "http://localhost:9991/help/"}]);
        menu.querySelector<HTMLElement>(".navbar-menu-item")!.click();
        expect(is_popover_open(menu)).toBe(false);
    });

    it("links to Zulip's support and sales on Zulip Cloud", () => {
        const app = render_with_app(() => <HelpMenu />);
        rendered = app;
        app.update((draft) => {
            draft.page_params = {...default_page_params, corporate_enabled: true};
        });
        const menu = open_menu(app, "help-menu");
        const support = {
            label: "Contact support",
            href: "http://localhost:9991/help/contact-support",
        };
        expect(links(menu).slice(1)).toEqual([support]);
        app.update((draft) => {
            draft.users[draft.current_user_id]!.role = 200;
        });
        expect(links(menu).slice(1)).toEqual([
            support,
            {label: "Contact sales", href: "http://localhost:9991/contact-sales"},
        ]);
    });

    it("opens the keyboard shortcuts", () => {
        const app = render_with_app(() => <HelpMenu />);
        rendered = app;
        const menu = open_menu(app, "help-menu");
        const item = menu.querySelector<HTMLButtonElement>("button.navbar-menu-item")!;
        expect(item.textContent).toBe("Keyboard shortcuts");
        item.click();
        flush();
        expect(info_overlay(app.state).tab()).toBe("keyboard-shortcuts");
        expect(is_popover_open(menu)).toBe(false);
    });

    it.each([
        ["Message formatting", "message-formatting"],
        ["Search filters", "search-filters"],
    ])("opens the %s help", (label, tab) => {
        const app = render_with_app(() => <HelpMenu />);
        rendered = app;
        const menu = open_menu(app, "help-menu");
        const item = [...menu.querySelectorAll<HTMLButtonElement>("button.navbar-menu-item")].find(
            (button) => button.textContent === label,
        )!;
        item.click();
        flush();
        expect(info_overlay(app.state).tab()).toBe(tab);
        expect(is_popover_open(menu)).toBe(false);
    });
});

describe("HelpMenu's About Zulip", () => {
    it("opens the About Zulip dialog, until it closes", () => {
        stub_dialog_api();
        const app = render_with_app(() => <HelpMenu />);
        rendered = app;
        const menu = open_menu(app, "help-menu");
        expect(app.container.querySelector(".about-zulip")).toBeNull();
        const item = [...menu.querySelectorAll<HTMLButtonElement>("button.navbar-menu-item")].find(
            (button) => button.textContent === "About Zulip",
        )!;
        item.click();
        flush();
        const dialog = app.container.querySelector<HTMLDialogElement>(".about-zulip")!;
        expect(dialog.open).toBe(true);
        expect(is_popover_open(menu)).toBe(false);
        press_esc_in_dialog(dialog);
        expect(app.container.querySelector(".about-zulip")).toBeNull();
    });

    it("opens at #about-zulip and goes back to the view behind it", async () => {
        stub_dialog_api();
        window.location.hash = "#inbox";
        rendered = render_with_app(() => <HelpMenu />);
        const {container} = rendered;
        const next_task = async (): Promise<void> => {
            await new Promise((resolve) => {
                setTimeout(resolve, 0);
            });
            flush();
        };
        await next_task();
        window.location.hash = "#about-zulip";
        await next_task();
        press_esc_in_dialog(container.querySelector(".about-zulip")!);
        await next_task();
        expect(container.querySelector(".about-zulip")).toBeNull();
        expect(window.location.hash).toBe("#inbox");
        window.location.hash = "";
    });
});

describe("GearMenu", () => {
    it("opens with g, and closes with g in it", () => {
        rendered = render_with_app(() => <GearMenu loads_appearance_controls={false} />);
        const menu = rendered.container.querySelector<HTMLElement>(".gear-menu")!;
        const press = (target: Element): KeyboardEvent => {
            const event = new KeyboardEvent("keydown", {
                key: "g",
                bubbles: true,
                cancelable: true,
            });
            target.dispatchEvent(event);
            flush();
            return event;
        };
        expect(press(document.body).defaultPrevented).toBe(true);
        expect(is_popover_open(menu)).toBe(true);
        expect(menu.contains(document.activeElement)).toBe(true);
        press(document.activeElement!);
        expect(is_popover_open(menu)).toBe(false);
        expect(document.activeElement).toBe(rendered.container.querySelector(".gear-menu-button"));
    });

    it("names the organization and links to the server's pages", () => {
        rendered = render_with_app(() => <GearMenu loads_appearance_controls={false} />);
        const button = rendered.container.querySelector(".gear-menu-button")!;
        expect(button.getAttribute("aria-label")).toBe("Main menu");
        const menu = open_menu(rendered, "gear-menu");
        expect(menu.querySelector(".gear-menu-realm-name")!.textContent).toBe("Zulip Dev");
        expect(menu.querySelector(".gear-menu-realm-url")!.textContent).toBe(
            "http://localhost:9991",
        );
        expect(links(menu)).toEqual([
            {label: "Channel settings", href: "#channels/subscribed"},
            {label: "Organization settings", href: "#organization"},
            {label: "Group settings", href: "#groups/your"},
            {label: "Personal settings", href: "#settings"},
            {label: "Usage statistics", href: "http://localhost:9991/stats"},
            {label: "Desktop & mobile apps", href: "https://zulip.com/apps/"},
            {label: "Integrations", href: "http://localhost:9991/integrations/"},
            {label: "API documentation", href: "http://localhost:9991/api/"},
        ]);

        rendered.update((draft) => {
            draft.realm.realm_name = "Zulip Community";
        });
        expect(menu.querySelector(".gear-menu-realm-name")!.textContent).toBe("Zulip Community");
        rendered.update((draft) => {
            draft.users[draft.current_user_id]!.is_guest = true;
        });
        expect(links(menu).map(({label}) => label)).not.toContain("Usage statistics");
    });

    it("tells a self-hosted server's version, and when it should be upgraded", () => {
        const state = make_app_state();
        state.settings_data = {
            realm_plan_type: 1,
            zulip_version: "11.4",
            zulip_merge_base: "11.4",
        };
        rendered = render_with_app(() => <GearMenu loads_appearance_controls={false} />, {state});
        const menu = open_menu(rendered, "gear-menu");
        const version = (): string | undefined =>
            menu.querySelector(".gear-menu-header-link")?.textContent;
        expect(version()).toBe("Zulip Server 11.4");
        const version_link = menu.querySelector<HTMLAnchorElement>(".gear-menu-header-link")!;
        expect(version_link.getAttribute("href")).toBe("#about-zulip");
        version_link.click();
        expect(is_popover_open(menu)).toBe(false);
        expect(links(menu)[0]?.label).toBe("Channel settings");
        rendered.update((draft) => {
            draft.realm.server_needs_upgrade = true;
        });
        expect(links(menu)[0]).toEqual({
            label: "Upgrade to the latest release",
            href: "https://zulip.readthedocs.io/en/stable/production/upgrade.html",
        });
        // Zulip Cloud keeps its servers current.
        rendered.update((draft) => {
            draft.settings_data["realm_plan_type"] = 3;
        });
        expect(version()).toBe("Zulip Cloud Standard");
        expect(links(menu)[0]?.label).toBe("Channel settings");
    });

    describe("for an organization's plan", () => {
        const plan_links = (
            settings_data: Record<string, unknown>,
            page_params: Partial<PageParams> = {},
        ): ReturnType<typeof links> => {
            rendered?.dispose();
            const state = make_app_state();
            state.settings_data = {
                realm_can_manage_billing_group: {
                    direct_members: [state.current_user_id],
                    direct_subgroups: [],
                },
                ...settings_data,
            };
            state.page_params = {...default_page_params, ...page_params};
            rendered = render_with_app(() => <GearMenu loads_appearance_controls={false} />, {
                state,
            });
            const common = new Set([
                "Channel settings",
                "Organization settings",
                "Group settings",
                "Personal settings",
                "Usage statistics",
                "Desktop & mobile apps",
                "Integrations",
                "API documentation",
            ]);
            return links(open_menu(rendered, "gear-menu")).filter(
                ({label}) => !common.has(label ?? ""),
            );
        };
        const labels = (...args: Parameters<typeof plan_links>): (string | null)[] =>
            plan_links(...args).map(({label}) => label);
        const cloud = {corporate_enabled: true};
        const free_plan = {realm_plan_type: 2, zulip_plan_is_not_limited: false};
        const plan_name = (): string | undefined =>
            rendered!.container.querySelector(".gear-menu-header-link")?.textContent;

        it("offers the free plan's organizations an upgrade or sponsorship", () => {
            expect(plan_links({...free_plan, realm_org_type: 20}, cloud)).toEqual([
                {
                    label: "Upgrade to Zulip Cloud Standard",
                    href: "http://localhost:9991/upgrade/",
                },
                {label: "Request sponsorship", href: "http://localhost:9991/sponsorship/"},
                {label: "Plans and pricing", href: "http://localhost:9991/plans/"},
            ]);
            expect(plan_name()).toBe("Zulip Cloud Free");
            expect(labels({...free_plan, realm_org_type: 10}, cloud)).toEqual([
                "Upgrade to Zulip Cloud Standard",
                "Plans and pricing",
            ]);
            expect(labels({...free_plan, realm_org_type: 35}, cloud)).toEqual([
                "Upgrade to Zulip Cloud Standard",
                "Request education pricing",
                "Plans and pricing",
            ]);
            expect(
                labels(
                    {...free_plan, realm_billing: {has_pending_sponsorship_request: true}},
                    cloud,
                ),
            ).toEqual(["Sponsorship request pending", "Plans and pricing"]);
        });

        it("links to the bills of a paid plan", () => {
            expect(plan_links({realm_plan_type: 3}, cloud)).toEqual([
                {label: "Billing", href: "http://localhost:9991/billing/"},
            ]);
            expect(plan_name()).toBe("Zulip Cloud Standard");
            expect(labels({realm_plan_type: 10}, cloud)).toEqual(["Billing"]);
            expect(plan_name()).toBe("Zulip Cloud Plus");
            expect(labels({realm_plan_type: 4}, cloud)).toEqual([]);
            expect(plan_name()).toBe("Zulip Cloud Standard (sponsored)");
        });

        it("links to the plan of a self-hosted server", () => {
            expect(plan_links({realm_plan_type: 1})).toEqual([
                {label: "Plan management", href: "http://localhost:9991/self-hosted-billing/"},
            ]);
        });

        it("asks for the address of the plan's page in the desktop app", async () => {
            const url = "https://selfhosting.example.com/login/abc";
            const fetch_mock = stub_fetch_routes({
                "/json/self-hosted-billing": () => success_response({billing_access_url: url}),
            });
            const open = vi.spyOn(window, "open").mockReturnValue(null);
            vi.stubGlobal("electron_bridge", {});
            plan_links({realm_plan_type: 1});
            const link = rendered!.container.querySelector<HTMLElement>(
                'a[href$="/self-hosted-billing/"]',
            )!;
            const event = new MouseEvent("click", {bubbles: true, cancelable: true});
            link.dispatchEvent(event);
            expect(event.defaultPrevented).toBe(true);
            await vi.waitFor(() => {
                expect(open).toHaveBeenCalledWith(url, "_blank", "noopener,noreferrer");
            });
            expect(fetch_mock).toHaveBeenCalledOnce();
        });

        it("offers nothing to those who may not manage billing", () => {
            const nobody = {
                realm_can_manage_billing_group: {direct_members: [], direct_subgroups: []},
            };
            expect(labels({...free_plan, ...nobody}, cloud)).toEqual([]);
            expect(plan_name()).toBe("Zulip Cloud Free");
        });

        it("asks to support Zulip where the server wants that", () => {
            expect(plan_links({}, {...cloud, promote_sponsoring_zulip: true})).toEqual([
                {label: "Support Zulip", href: "https://zulip.com/help/support-zulip-project"},
            ]);
        });

        it("offers a demo organization nothing before it is permanent", () => {
            const app = render_with_app(() => <GearMenu loads_appearance_controls={false} />);
            rendered = app;
            app.update((draft) => {
                draft.realm.demo_organization_scheduled_deletion_date = 1;
                draft.settings_data = {
                    ...free_plan,
                    realm_can_manage_billing_group: {
                        direct_members: [draft.current_user_id],
                        direct_subgroups: [],
                    },
                };
                draft.page_params = {...default_page_params, ...cloud};
            });
            const menu = open_menu(app, "gear-menu");
            expect(plan_name()).toBeUndefined();
            expect(links(menu).map(({label}) => label)).not.toContain("Request sponsorship");
        });
    });

    it("focuses its first item when opened, and moves with the arrow keys", () => {
        rendered = render_with_app(() => <GearMenu loads_appearance_controls={false} />);
        open_menu(rendered, "gear-menu");
        const focused_label = (): string | null | undefined =>
            document.activeElement?.querySelector(".popover-menu-item-label")?.textContent;
        // As the web app's gear menu, whose settings links come
        // first.
        expect(focused_label()).toBe("Channel settings");
        const press = (key: string): void => {
            document.activeElement!.dispatchEvent(
                new KeyboardEvent("keydown", {key, bubbles: true}),
            );
        };
        press("ArrowDown");
        expect(focused_label()).toBe("Organization settings");
        press("ArrowDown");
        expect(focused_label()).toBe("Group settings");
        press("ArrowUp");
        press("ArrowUp");
        press("ArrowUp");
        expect(focused_label()).toBe("API documentation");
        press("j");
        expect(focused_label()).toBe("Channel settings");
        press("k");
        expect(focused_label()).toBe("API documentation");
    });

    it("closes when the user goes elsewhere", () => {
        rendered = render_with_app(() => <GearMenu loads_appearance_controls={false} />);
        open_menu(rendered, "gear-menu");
        flush();
        const menu = rendered.container.querySelector(".gear-menu")!;
        expect(is_popover_open(menu)).toBe(true);
        window.history.replaceState(null, "", "#recent");
        window.dispatchEvent(new HashChangeEvent("hashchange"));
        expect(is_popover_open(menu)).toBe(false);
    });

    it("closes with Ctrl+[, Zulip's other name for Esc", () => {
        rendered = render_with_app(() => <GearMenu loads_appearance_controls={false} />);
        open_menu(rendered, "gear-menu");
        flush();
        const menu = rendered.container.querySelector(".gear-menu")!;
        document.activeElement!.dispatchEvent(
            new KeyboardEvent("keydown", {key: "[", ctrlKey: true, bubbles: true}),
        );
        expect(is_popover_open(menu)).toBe(false);
    });

    it("goes to the menu beside it with the left and right arrow keys", () => {
        rendered = render_with_app(() => (
            <>
                <HelpMenu />
                <GearMenu loads_appearance_controls={false} />
                <button type="button" class="right-sidebar-toggle-button">
                    Users
                </button>
            </>
        ));
        const {container} = rendered;
        const help_menu = container.querySelector<HTMLElement>(".help-menu")!;
        const gear_menu = open_menu(rendered, "gear-menu");
        const press = (key: string): void => {
            document.activeElement!.dispatchEvent(
                new KeyboardEvent("keydown", {key, bubbles: true}),
            );
            flush();
        };
        press("ArrowLeft");
        expect(is_popover_open(gear_menu)).toBe(false);
        expect(is_popover_open(help_menu)).toBe(true);
        expect(help_menu.contains(document.activeElement)).toBe(true);
        // The help menu is the first.
        press("ArrowLeft");
        expect(is_popover_open(help_menu)).toBe(true);
        press("ArrowRight");
        expect(is_popover_open(gear_menu)).toBe(true);
        press("ArrowRight");
        expect(is_popover_open(gear_menu)).toBe(false);
        expect(document.activeElement).toBe(
            container.querySelector(".right-sidebar-toggle-button"),
        );
        // From a menu's button too.
        container.querySelector<HTMLElement>(".gear-menu-button")!.focus();
        press("ArrowLeft");
        expect(is_popover_open(help_menu)).toBe(true);
    });

    it("opens group settings and the invite dialog", () => {
        const state = make_app_state();
        state.realm.realm_can_invite_users_group = {
            direct_members: [state.current_user_id],
            direct_subgroups: [],
        };
        rendered = render_with_app(() => <GearMenu loads_appearance_controls={false} />, {state});
        const menu = open_menu(rendered, "gear-menu");
        const items = [...menu.querySelectorAll(".navbar-menu-item")].map(
            (item) => item.textContent,
        );
        // As in the web app, invitations come last.
        expect(items).toEqual([
            "Channel settings",
            "Organization settings",
            "Group settings",
            "Personal settings",
            "Usage statistics",
            "Desktop & mobile apps",
            "Integrations",
            "API documentation",
            "Invite users",
        ]);
        expect(
            menu.querySelector<HTMLAnchorElement>('a.navbar-menu-item[href="#groups/your"]')!
                .target,
        ).toBe("");
        const invite = [
            ...menu.querySelectorAll<HTMLButtonElement>("button.navbar-menu-item"),
        ].find((item) => item.textContent === "Invite users")!;
        invite.click();
        flush();
        expect(is_invite_dialog_open()).toBe(true);
        expect(is_popover_open(menu)).toBe(false);
        close_invite_dialog();
    });

    it("lets the owner of a demo organization make it permanent", () => {
        const state = make_app_state();
        state.users[state.current_user_id]!.role = 200;
        state.realm.demo_organization_scheduled_deletion_date = 1;
        rendered = render_with_app(() => <GearMenu loads_appearance_controls={false} />, {state});
        const menu = open_menu(rendered, "gear-menu");
        const labels = (): string[] =>
            [...menu.querySelectorAll(".navbar-menu-item")]
                .slice(0, 2)
                .map((item) => item.textContent);
        expect(labels()).toEqual(["Demo organization", "Channel settings"]);
        rendered.update((draft) => {
            draft.users[draft.current_user_id]!.role = 100;
        });
        expect(labels()).toEqual(["Demo organization", "Convert into permanent organization"]);
        menu.querySelector<HTMLButtonElement>("button.navbar-menu-item")!.click();
        flush();
        expect(is_convert_dialog_open()).toBe(true);
        close_convert_dialog();
    });

    it("leaves out what the user may not do", () => {
        const state = make_app_state();
        state.users[state.current_user_id]!.is_guest = true;
        state.users[state.current_user_id]!.role = 600;
        // Guests may not invite, even when named.
        state.realm.realm_can_invite_users_group = {
            direct_members: [state.current_user_id],
            direct_subgroups: [],
        };
        rendered = render_with_app(() => <GearMenu loads_appearance_controls={false} />, {state});
        const menu = open_menu(rendered, "gear-menu");
        const items = [...menu.querySelectorAll(".navbar-menu-item")].map(
            (item) => item.textContent,
        );
        expect(items).toEqual([
            "Channel settings",
            "Organization settings",
            "Personal settings",
            "Desktop & mobile apps",
            "Integrations",
            "API documentation",
        ]);
    });
});

describe("the menus for spectators", () => {
    const labels = (menu: HTMLElement): (string | null)[] =>
        [...menu.querySelectorAll(".navbar-menu-item")].map((item) => item.textContent);

    it("have no help with writing", () => {
        rendered = render_with_app(() => <HelpMenu />, {
            state: make_app_state({is_spectator: true}),
        });
        expect(labels(open_menu(rendered, "help-menu"))).not.toContain("Message formatting");
    });

    it("pick the app's language", () => {
        const app = render_with_app(
            () => (
                <>
                    <GearMenu loads_appearance_controls={false} />
                    <SelectLanguageDialog />
                </>
            ),
            {state: make_app_state({is_spectator: true})},
        );
        rendered = app;
        [...open_menu(app, "gear-menu").querySelectorAll<HTMLButtonElement>("button")]
            .find((button) => button.textContent === "Select language")!
            .click();
        flush();
        expect(app.container.querySelector(":scope .select-language-notes a")?.textContent).toBe(
            "Zulip translation guidelines",
        );
        const languages = [
            ...app.container.querySelectorAll<HTMLButtonElement>(".select-language-option"),
        ];
        expect(languages.find((option) => option.ariaCurrent === "true")?.lang).toBe("en");
        languages.find((option) => option.lang === "de")!.click();
        flush();
        expect(app.actions.calls).toEqual([["set_spectator_setting", "default_language", "de"]]);
        expect(app.container.querySelector(".select-language-dialog")).toBeNull();
    });

    it("have the appearance and logging in, and no settings", async () => {
        const app = render_with_app(() => <GearMenu loads_appearance_controls />, {
            state: make_app_state({is_spectator: true}),
        });
        rendered = app;
        const menu = open_menu(app, "gear-menu");
        await vi.waitFor(() => {
            flush();
            expect(menu.querySelector("[role=menuitemradio]")).not.toBeNull();
        });
        expect(menu.querySelector("a[href^='#settings']")).toBeNull();
        expect(menu.querySelector("a[href^='#organization']")).toBeNull();
        const log_in = [...menu.querySelectorAll<HTMLButtonElement>("button")].find(
            (button) => button.textContent === "Log in",
        )!;
        log_in.click();
        expect(app.actions.calls).toEqual([["log_in"]]);
    });
});
