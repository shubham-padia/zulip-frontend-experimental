import {flush} from "solid-js";
import {afterEach, beforeEach, describe, expect, it} from "vitest";

import {PopoverLayer} from "../../src/popovers/popover_layer.tsx";
import {close_popover, toggle_popover} from "../../src/popovers/popover_state.ts";
import type {AppState} from "../../src/state/types.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {stub_popover_api} from "../fixtures/popover.ts";
import type {RenderedApp} from "../fixtures/render_with_app.tsx";
import {render_with_app} from "../fixtures/render_with_app.tsx";

let rendered: RenderedApp | undefined;
let anchor: HTMLButtonElement | undefined;

beforeEach(() => {
    stub_popover_api();
    localStorage.clear();
});

afterEach(() => {
    close_popover();
    flush();
    rendered?.dispose();
    rendered = undefined;
    anchor?.remove();
});

function render_layer(state: AppState): RenderedApp {
    rendered = render_with_app(() => <PopoverLayer />, {state});
    anchor = document.createElement("button");
    document.body.append(anchor);
    return rendered;
}

function open_more_views(condensed: boolean, in_home_view = true): HTMLElement | null {
    toggle_popover({
        kind: "more_views",
        condensed,
        in_home_view,
        anchor: anchor!,
        placement: "right-start",
    });
    flush();
    return document.querySelector(".more-views-popover");
}

function views(menu: HTMLElement): [string | null, string | null][] {
    return [...menu.querySelectorAll<HTMLAnchorElement>(".more-views-link")].map((link) => [
        link.querySelector(".more-views-label")!.textContent,
        link.getAttribute("href"),
    ]);
}

function labels(menu: HTMLElement): (string | null)[] {
    return [...menu.querySelectorAll(".popover-menu-item-label")].map((label) => label.textContent);
}

function unpinned(...fragments: string[]): AppState["navigation_views"] {
    return Object.fromEntries(
        fragments.map((fragment) => [fragment, {fragment, is_pinned: false}]),
    );
}

describe("the More views menu", () => {
    it("lists the unpinned views, and pins one, live", () => {
        const state = make_app_state();
        state.unread_mention_count = 3;
        state.navigation_views = unpinned("narrow/is/mentioned", "drafts");
        const app = render_layer(state);
        const menu = open_more_views(false)!;
        expect(menu.getAttribute("aria-label")).toBe("Other views");
        expect(views(menu)).toEqual([
            ["Mentions", "#narrow/is/mentioned"],
            ["Drafts", "#drafts"],
        ]);
        expect(menu.querySelector(":scope .more-views-link .unread-count")!.textContent).toBe("3");
        const pin = menu.querySelector<HTMLButtonElement>(".more-views-pin-button")!;
        expect(pin.getAttribute("aria-label")).toBe("Pin Mentions to views");
        pin.click();
        flush();
        expect(app.actions.calls).toEqual([
            ["set_navigation_view_pinned", "narrow/is/mentioned", true],
        ]);
        app.update((draft) => {
            Reflect.deleteProperty(draft.navigation_views, "narrow/is/mentioned");
        });
        expect(views(menu)).toEqual([["Drafts", "#drafts"]]);
        app.update((draft) => {
            Reflect.deleteProperty(draft.navigation_views, "drafts");
        });
        expect(document.querySelector(".more-views-popover")).toBeNull();
    });
});

describe("the collapsed views' menu", () => {
    it("lists the views that are not icons, with the home view's options", () => {
        const state = make_app_state();
        state.unread_message_ids = {5: true};
        state.navigation_views = unpinned("inbox");
        const app = render_layer(state);
        const menu = open_more_views(true, false)!;
        expect(menu.getAttribute("aria-label")).toBe("Other views");
        expect(views(menu).map(([name]) => name)).toEqual(["Inbox", "Drafts"]);
        expect(menu.querySelectorAll(".more-views-pin-button")).toHaveLength(1);
        expect(labels(menu).slice(-2)).toEqual(["Mark messages as read", "Hide unread counter"]);
        [...menu.querySelectorAll<HTMLElement>(".popover-menu-item")].at(-1)!.click();
        flush();
        expect(app.actions.calls).toEqual([
            ["update_view_settings", {web_left_sidebar_unreads_count_summary: false}],
        ]);
    });

    it("has no home view options in the home view", () => {
        const state = make_app_state();
        state.navigation_views = unpinned("inbox");
        render_layer(state);
        const menu = open_more_views(true, true)!;
        expect(labels(menu)).not.toContain("Show unread counter");
        expect(labels(menu)).not.toContain("Hide unread counter");
    });
});
