import {afterEach, describe, expect, it, vi} from "vitest";

import {Navbar} from "../../src/layout/navbar.tsx";
import {is_generated_realm_icon_url, realm_initial} from "../../src/layout/realm_icon.tsx";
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
    function render_navbar(icon_source: string): RenderedApp {
        stub_popover_api();
        const state = make_app_state();
        state.realm.realm_name = "zulip";
        state.realm.realm_icon_url = "/user_avatars/2/realm/icon.png";
        state.settings_data = {...state.settings_data, realm_icon_source: icon_source};
        rendered = render_with_app(
            () => (
                <Navbar
                    narrow={undefined}
                    history_depth={0}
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
        const icon = (): Element => app.container.querySelector(".navbar-brand-icon")!;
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
});
