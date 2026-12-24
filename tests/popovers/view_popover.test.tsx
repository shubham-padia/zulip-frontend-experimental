import {flush} from "solid-js";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {compose_drafts} from "../../src/compose/compose_drafts.ts";
import {PopoverLayer} from "../../src/popovers/popover_layer.tsx";
import type {SidebarMenuView} from "../../src/popovers/popover_state.ts";
import {close_popover, toggle_popover} from "../../src/popovers/popover_state.ts";
import {mark_all_as_read_counts} from "../../src/popovers/view_popover_data.ts";
import type {AppState} from "../../src/state/types.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_user_topics} from "../fixtures/example_user_topic.ts";
import {stub_popover_api} from "../fixtures/popover.ts";
import type {RenderedApp} from "../fixtures/render_with_app.tsx";
import {render_with_app} from "../fixtures/render_with_app.tsx";

let rendered: RenderedApp | undefined;
let anchor: HTMLButtonElement | undefined;

beforeEach(() => {
    stub_popover_api();
    localStorage.clear();
    HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) {
        this.open = true;
    });
    HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) {
        this.open = false;
    });
});

afterEach(() => {
    close_popover();
    flush();
    // Closes a dialog a test left open.
    document.querySelector<HTMLElement>(".view-confirm-dialog .dialog-cancel")?.click();
    flush();
    rendered?.dispose();
    rendered = undefined;
    anchor?.remove();
});

function render_layer(state: AppState = make_app_state()): RenderedApp {
    rendered = render_with_app(() => <PopoverLayer />, {state});
    anchor = document.createElement("button");
    document.body.append(anchor);
    return rendered;
}

// A server without navigation views, whose menus are the web app's.
function old_server_state(): AppState {
    const state = make_app_state();
    state.realm.zulip_feature_level = 389;
    return state;
}

function open_view(view: SidebarMenuView): HTMLElement | null {
    toggle_popover({kind: "view", view, anchor: anchor!, placement: "right-start"});
    flush();
    return document.querySelector(".view-popover");
}

function labels(element: HTMLElement): (string | null)[] {
    return [...element.querySelectorAll(".popover-menu-item-label")].map(
        (label) => label.textContent,
    );
}

function click_item(element: HTMLElement, label: string): void {
    const found = [...element.querySelectorAll<HTMLElement>(".popover-menu-item")].find(
        (candidate) => candidate.textContent === label,
    );
    if (found === undefined) {
        throw new Error(`No item ${label}`);
    }
    found.click();
    flush();
}

function dialog(): HTMLDialogElement | null {
    return document.querySelector(".view-confirm-dialog");
}

function submit_dialog(): void {
    dialog()!.querySelector<HTMLButtonElement>(".dialog-submit")!.click();
    flush();
}

describe("the home view's menu", () => {
    it("marks messages as read and hides the unread counter, live", () => {
        const state = old_server_state();
        state.unread_message_ids = {5: true};
        const app = render_layer(state);
        const menu = open_view("inbox")!;
        expect(menu.getAttribute("aria-label")).toBe("Inbox options");
        expect(labels(menu)).toEqual(["Mark messages as read", "Hide unread counter"]);
        app.update((draft) => {
            draft.unread_message_ids = {};
            draft.user_settings.web_left_sidebar_unreads_count_summary = false;
        });
        expect(labels(menu)).toEqual(["Show unread counter"]);
        click_item(menu, "Show unread counter");
        expect(app.actions.calls).toEqual([
            ["change_settings", {web_left_sidebar_unreads_count_summary: true}],
        ]);
        expect(document.querySelector(".view-popover")).toBeNull();
    });

    it("offers another view as the home view", () => {
        const app = render_layer(old_server_state());
        const menu = open_view("recent")!;
        expect(labels(menu)).toEqual(["Make recent conversations my home view"]);
        expect(menu.querySelector(".popover-menu-item-highlight")!.textContent).toBe(
            "recent conversations",
        );
        click_item(menu, "Make recent conversations my home view");
        click_item(open_view("combined_feed")!, "Make combined feed my home view");
        expect(app.actions.calls).toEqual([
            ["change_settings", {web_home_view: "recent_topics"}],
            ["change_settings", {web_home_view: "all_messages"}],
        ]);
    });

    it("asks which messages to mark as read", async () => {
        const state = old_server_state();
        state.unread_message_ids = {5: true};
        const app = render_layer(state);
        click_item(open_view("inbox")!, "Mark messages as read");
        expect(dialog()!.querySelector("h2")!.textContent).toBe("Choose messages to mark as read");
        const select = dialog()!.querySelector("select")!;
        expect(select.value).toBe("topics_not_followed");
        select.value = "all_messages";
        select.dispatchEvent(new Event("change"));
        flush();
        expect(dialog()!.querySelector(".view-confirm-count")!.textContent).toBe(
            "1 message will be marked as read.",
        );
        // The server left out older unreads, which the count can't include.
        app.update((draft) => {
            draft.old_unreads_missing = true;
        });
        expect(dialog()!.querySelector(".view-confirm-count")!.textContent).toBe(
            "1+ messages will be marked as read.",
        );
        submit_dialog();
        expect(app.actions.calls).toEqual([["mark_all_as_read", "all_messages"]]);
        await vi.waitFor(() => {
            expect(dialog()).toBeNull();
        });
        expect(document.activeElement).toBe(anchor);
    });

    it("closes the dialog without marking on Cancel", () => {
        const state = old_server_state();
        state.unread_message_ids = {5: true};
        const app = render_layer(state);
        click_item(open_view("inbox")!, "Mark messages as read");
        dialog()!.querySelector<HTMLButtonElement>(".dialog-cancel")!.click();
        flush();
        expect(dialog()).toBeNull();
        expect(app.actions.calls).toEqual([]);
    });
});

describe("the starred messages' menu", () => {
    it("unstars all messages after asking, and toggles the count", () => {
        const state = old_server_state();
        state.starred_message_count = 2;
        const app = render_layer(state);
        const menu = open_view("starred")!;
        expect(labels(menu)).toEqual(["Unstar all messages", "Hide starred message count"]);
        click_item(menu, "Unstar all messages");
        expect(dialog()!.textContent).toContain(
            "Are you sure you want to unstar all starred messages? This action cannot be undone.",
        );
        submit_dialog();
        click_item(open_view("starred")!, "Hide starred message count");
        expect(app.actions.calls).toEqual([
            ["unstar_all_messages"],
            ["change_settings", {starred_message_counts: false}],
        ]);
    });

    it("only shows the count without starred messages", () => {
        const state = old_server_state();
        state.starred_message_count = 0;
        state.user_settings.starred_message_counts = false;
        render_layer(state);
        expect(labels(open_view("starred")!)).toEqual(["Show starred message count"]);
    });
});

describe("the drafts' menu", () => {
    it("deletes all drafts after asking, and opens only with drafts", () => {
        const state = old_server_state();
        render_layer(state);
        expect(open_view("drafts")).toBeNull();
        close_popover();
        const drafts = compose_drafts(state);
        drafts.add({
            kind: "channel",
            channel_id: 9,
            topic: "lunch",
            content: "Pizza?",
            updated_at: 1000,
            is_sending_saving: false,
        });
        flush();
        click_item(open_view("drafts")!, "Delete all drafts");
        expect(dialog()!.querySelector(".dialog-submit")!.textContent).toBe("Delete");
        submit_dialog();
        expect(drafts.count()).toBe(0);
    });
});

describe("pinning views", () => {
    it("unpins a view and pins it again, live", () => {
        const app = render_layer();
        const menu = open_view("mentions")!;
        expect(menu.getAttribute("aria-label")).toBe("Mentions options");
        expect(labels(menu)).toEqual(["Move to other views"]);
        click_item(menu, "Move to other views");
        app.update((draft) => {
            draft.navigation_views["narrow/is/mentioned"] = {
                fragment: "narrow/is/mentioned",
                is_pinned: false,
            };
        });
        click_item(open_view("mentions")!, "Pin to views");
        expect(app.actions.calls).toEqual([
            ["set_navigation_view_pinned", "narrow/is/mentioned", false],
            ["set_navigation_view_pinned", "narrow/is/mentioned", true],
        ]);
    });

    it("adds the item after the web app's items", () => {
        const state = make_app_state();
        state.starred_message_count = 2;
        render_layer(state);
        const menu = open_view("starred")!;
        expect(labels(menu)).toEqual([
            "Unstar all messages",
            "Hide starred message count",
            "Move to other views",
        ]);
        expect(menu.querySelectorAll(".popover-menu-separator")).toHaveLength(1);
        close_popover();
        flush();
        expect(labels(open_view("drafts")!)).toEqual(["Move to other views"]);
    });
});

describe("mark_all_as_read_counts", () => {
    it("counts the unread messages of each scope", () => {
        const state = make_app_state();
        state.unread_message_ids = {1: true, 2: true, 3: true, 4: true, 5: true};
        state.unread_direct_message_count = 1;
        state.unread_topic_counts = {9: {lunch: 2, dinner: 2}};
        state.user_topics = make_user_topics({9: {lunch: "followed", dinner: "muted"}});
        expect(mark_all_as_read_counts(state)).toEqual({
            all_messages: 5,
            muted_topics: 2,
            topics_not_followed: 2,
        });
    });
});
