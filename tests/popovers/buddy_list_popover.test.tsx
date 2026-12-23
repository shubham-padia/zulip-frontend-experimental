import {flush} from "solid-js";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {PopoverLayer} from "../../src/popovers/popover_layer.tsx";
import {close_popover} from "../../src/popovers/popover_state.ts";
import {RightSidebar} from "../../src/right_sidebar/right_sidebar.tsx";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_user_group} from "../fixtures/example_group.ts";
import {make_user} from "../fixtures/example_user.ts";
import {stub_popover_api} from "../fixtures/popover.ts";
import type {RenderedApp} from "../fixtures/render_with_app.tsx";
import {render_with_app} from "../fixtures/render_with_app.tsx";

let rendered: RenderedApp | undefined;

beforeEach(() => {
    stub_popover_api();
    Element.prototype.scrollIntoView = vi.fn();
});

afterEach(() => {
    close_popover();
    flush();
    rendered?.dispose();
    rendered = undefined;
});

// Iago (11) is the current user, a member; the fixture lets members
// invite by email.
function render_sidebar(): RenderedApp {
    rendered = render_with_app(
        () => (
            <>
                <RightSidebar narrow={undefined} />
                <PopoverLayer />
            </>
        ),
        {
            state: make_app_state({
                users: {11: make_user({user_id: 11, full_name: "Iago"})},
                user_groups: {
                    11: make_user_group({id: 11, name: "role:administrators", members: []}),
                    14: make_user_group({id: 14, name: "role:members", members: [11]}),
                },
            }),
        },
    );
    return rendered;
}

function menu_button(app: RenderedApp): HTMLButtonElement {
    return app.container.querySelector<HTMLButtonElement>(".buddy-list-menu-button")!;
}

function open_menu(app: RenderedApp): HTMLElement {
    menu_button(app).click();
    flush();
    return app.container.querySelector<HTMLElement>(".buddy-list-popover")!;
}

function choices(menu: HTMLElement): string[] {
    return [...menu.querySelectorAll('[role="menuitemradio"]')].map(
        (choice) => `${choice.textContent} ${choice.getAttribute("aria-checked")}`,
    );
}

describe("BuddyListPopover", () => {
    it("opens from the user list's button with Zulip's items", () => {
        const app = render_sidebar();
        const button = menu_button(app);
        expect(button.getAttribute("aria-label")).toBe("User list menu");
        expect(button.getAttribute("aria-expanded")).toBe("false");
        const menu = open_menu(app);
        expect(button.getAttribute("aria-expanded")).toBe("true");
        expect(menu.getAttribute("aria-label")).toBe("User list menu");
        expect(menu.querySelector(".popover-menu-header")?.textContent).toBe("User list style");
        expect(choices(menu)).toEqual([
            "Compact false",
            "Show status text false",
            "Show avatar true",
        ]);
        const invite = menu.querySelector<HTMLAnchorElement>('a[role="menuitem"]');
        expect(invite?.textContent).toBe("Invite users to organization");
        expect(invite?.getAttribute("href")).toBe("#invite");
        // The first choice takes the focus, as in Zulip's menus.
        expect(document.activeElement?.textContent).toBe("Compact");

        // A second press closes it.
        button.click();
        flush();
        expect(app.container.querySelector(".buddy-list-popover")).toBeNull();
    });

    it("changes the user list style and closes", () => {
        const app = render_sidebar();
        const menu = open_menu(app);
        const compact = [...menu.querySelectorAll<HTMLElement>('[role="menuitemradio"]')][0]!;
        compact.click();
        flush();
        expect(app.actions.calls).toEqual([["change_settings", {user_list_style: "compact"}]]);
        expect(app.container.querySelector(".buddy-list-popover")).toBeNull();
        expect(document.activeElement).toBe(menu_button(app));

        // The menu shows the setting as events change it.
        app.update((draft) => {
            draft.user_settings.user_list_style = "with_status";
        });
        expect(choices(open_menu(app))).toEqual([
            "Compact false",
            "Show status text true",
            "Show avatar false",
        ]);

        // Choosing the current style changes nothing.
        const current = app.container.querySelector<HTMLElement>('[aria-checked="true"]')!;
        current.click();
        flush();
        expect(app.actions.calls).toEqual([["change_settings", {user_list_style: "compact"}]]);
    });

    it("offers the invitation only to users who may invite, live", () => {
        const app = render_sidebar();
        const menu = open_menu(app);
        app.update((draft) => {
            draft.users[11]!.is_guest = true;
        });
        expect(menu.querySelector('a[role="menuitem"]')).toBeNull();
        expect(menu.querySelector(".popover-menu-separator")).toBeNull();
    });
});
