import {flush} from "solid-js";
import {afterEach, describe, expect, it, vi} from "vitest";

import {Navbar} from "../../src/layout/navbar.tsx";
import {is_generated_realm_icon_url, realm_initial} from "../../src/layout/realm_icon.tsx";
import {EXTRA_LONG_HOVER_DELAY_MS} from "../../src/tooltips/tooltip.tsx";
import {make_app_state} from "../fixtures/app_state.ts";
import {stub_popover_api} from "../fixtures/popover.ts";
import type {RenderedApp} from "../fixtures/render_with_app.tsx";
import {render_with_app} from "../fixtures/render_with_app.tsx";

let rendered: RenderedApp | undefined;

afterEach(() => {
    rendered?.dispose();
    rendered = undefined;
});

describe("realm_initial", () => {
    it("is the first letter of the name, in capitals", () => {
        expect(realm_initial("zulip")).toBe("Z");
        expect(realm_initial("  écoles")).toBe("É");
        expect(realm_initial("𝒵ebra")).toBe("𝒵");
        expect(realm_initial("")).toBe("");
    });
});

describe("is_generated_realm_icon_url", () => {
    it("knows the server's generated icons from uploaded ones", () => {
        expect(
            is_generated_realm_icon_url(
                "https://secure.gravatar.com/avatar/62429d594b6ffc712f54aee976a18b44?d=identicon",
            ),
        ).toBe(true);
        expect(is_generated_realm_icon_url("/static/images/default-avatar.png?version=0")).toBe(
            true,
        );
        expect(is_generated_realm_icon_url("/user_avatars/2/realm/icon.png?version=3")).toBe(false);
    });
});

describe("Navbar", () => {
    function render_navbar(
        icon_source: string,
        settings_data: Record<string, unknown> = {},
    ): RenderedApp {
        stub_popover_api();
        const state = make_app_state();
        state.realm.realm_name = "zulip";
        state.realm.realm_icon_url = "/user_avatars/2/realm/icon.png";
        state.settings_data = {
            ...state.settings_data,
            realm_icon_source: icon_source,
            ...settings_data,
        };
        rendered = render_with_app(
            () => (
                <Navbar
                    narrow={undefined}
                    on_search={vi.fn()}
                    loads_appearance_controls={false}
                    left_sidebar_open={false}
                    left_sidebar_id="left"
                    left_toggle_button_ref={vi.fn()}
                    on_toggle_left_sidebar={vi.fn()}
                    right_sidebar={undefined}
                />
            ),
            {state},
        );
        return rendered;
    }

    it("shows an uploaded icon, or else the Frosted tile, live", () => {
        const app = render_navbar("U");
        const icon = (): Element => app.container.querySelector(".realm-brand-icon")!;
        expect(icon().getAttribute("src")).toBe("/user_avatars/2/realm/icon.png");
        app.update((draft) => {
            draft.settings_data = {...draft.settings_data, realm_icon_source: "G"};
        });
        expect(icon().tagName).toBe("SPAN");
        expect(icon().classList.contains("realm-icon-tile")).toBe(true);
        expect(icon().textContent).toBe("Z");
        expect(icon().getAttribute("aria-hidden")).toBe("true");
        app.update((draft) => {
            draft.realm.realm_name = "acme";
        });
        expect(icon().textContent).toBe("A");
    });
    it("shows an uploaded logo instead, in the theme's version", () => {
        const app = render_navbar("U", {
            realm_logo_source: "U",
            realm_logo_url: "/day.png",
            realm_night_logo_source: "D",
            realm_night_logo_url: "/default.svg",
            user_settings: {color_scheme: 2},
        });
        const logo = (): Element | null => app.container.querySelector(".realm-brand-logo");
        expect(logo()?.getAttribute("alt")).toBe("Logo for zulip");
        expect(app.container.querySelector(".realm-brand-icon")).toBeNull();
        // The light theme's logo stands in for the dark theme's.
        expect(logo()?.getAttribute("src")).toBe("/day.png");
        function set_settings(settings_data: Record<string, unknown>): void {
            app.update((draft) => {
                draft.settings_data = {...draft.settings_data, ...settings_data};
            });
        }
        set_settings({realm_night_logo_source: "U", realm_night_logo_url: "/night.png"});
        expect(logo()?.getAttribute("src")).toBe("/night.png");
        set_settings({user_settings: {color_scheme: 3}});
        expect(logo()?.getAttribute("src")).toBe("/day.png");
        set_settings({realm_logo_source: "D"});
        expect(logo()).toBeNull();
        expect(app.container.querySelector(".realm-brand-name")?.textContent).toBe("zulip");
    });

    it("names the home view and its key in the logo's tooltip", () => {
        vi.useFakeTimers();
        const app = render_navbar("G");
        function tooltip_text(): string | null | undefined {
            const brand = app.container.querySelector(".realm-brand");
            brand?.dispatchEvent(new PointerEvent("pointerenter", {pointerType: "mouse"}));
            vi.advanceTimersByTime(EXTRA_LONG_HOVER_DELAY_MS);
            flush();
            const id = brand?.getAttribute("aria-describedby") ?? "";
            const text = document.querySelector(`#${CSS.escape(id)}`)?.textContent;
            brand?.dispatchEvent(new PointerEvent("pointerleave", {pointerType: "mouse"}));
            vi.advanceTimersByTime(1000);
            flush();
            return text;
        }
        expect(tooltip_text()).toBe("Go to home view (Inbox)Esc");
        app.update((draft) => {
            draft.user_settings.web_home_view = "recent_topics";
            draft.user_settings.web_escape_navigates_to_home_view = false;
        });
        expect(tooltip_text()).toBe("Go to home view (Recent conversations)Ctrl[");
        vi.useRealTimers();
    });
});
