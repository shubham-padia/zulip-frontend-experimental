import {flush} from "solid-js";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {
    clear_folder_filter_request,
    folder_filter_request,
} from "../../src/channels/channels_route.ts";
import {PopoverLayer} from "../../src/popovers/popover_layer.tsx";
import {close_popover, toggle_popover} from "../../src/popovers/popover_state.ts";
import type {AppState} from "../../src/state/types.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_user} from "../fixtures/example_user.ts";
import {stub_popover_api} from "../fixtures/popover.ts";
import type {RenderedApp} from "../fixtures/render_with_app.tsx";
import {render_with_app} from "../fixtures/render_with_app.tsx";

let rendered: RenderedApp | undefined;
let anchor: HTMLButtonElement | undefined;

beforeEach(() => {
    stub_popover_api();
});

afterEach(() => {
    close_popover();
    flush();
    rendered?.dispose();
    rendered = undefined;
    anchor?.remove();
    clear_folder_filter_request();
});

function render_layer(state: AppState = make_app_state()): RenderedApp {
    rendered = render_with_app(() => <PopoverLayer />, {state});
    anchor = document.createElement("button");
    document.body.append(anchor);
    return rendered;
}

function item(menu: HTMLElement, label: string): HTMLElement {
    const found = [...menu.querySelectorAll<HTMLElement>(".popover-menu-item")].find(
        (candidate) => candidate.textContent === label,
    );
    if (found === undefined) {
        throw new Error(`No item ${label}`);
    }
    return found;
}

function checked(menu: HTMLElement): (string | null)[] {
    return [...menu.querySelectorAll('[role="menuitemradio"][aria-checked="true"]')].map(
        (choice) => choice.textContent,
    );
}

describe("the left sidebar's menu", () => {
    function open_menu(set_all_collapsed = vi.fn()): HTMLElement {
        toggle_popover({
            kind: "left_sidebar_menu",
            set_all_collapsed,
            anchor: anchor!,
            placement: "right-start",
        });
        flush();
        return document.querySelector(".left-sidebar-menu-popover")!;
    }

    it("expands and collapses all sections", () => {
        render_layer();
        const set_all_collapsed = vi.fn();
        item(open_menu(set_all_collapsed), "Expand all sections").click();
        flush();
        expect(document.querySelector(".left-sidebar-menu-popover")).toBeNull();
        item(open_menu(set_all_collapsed), "Collapse all sections").click();
        flush();
        expect(set_all_collapsed.mock.calls).toEqual([[false], [true]]);
    });

    it("changes the sidebar's settings, and shows them live", () => {
        const app = render_layer();
        let menu = open_menu();
        expect(checked(menu)).toEqual(["Unmuted channels and topics", "Top topic in the channel"]);
        item(menu, "Don't group channels by folder").click();
        flush();
        menu = open_menu();
        item(menu, "No channels").click();
        flush();
        menu = open_menu();
        item(menu, "List of topics").click();
        flush();
        menu = open_menu();
        // The current choice changes nothing.
        item(menu, "Unmuted channels and topics").click();
        flush();
        expect(app.actions.calls).toEqual([
            ["update_view_settings", {web_left_sidebar_show_channel_folders: false}],
            ["update_view_settings", {web_stream_unreads_count_display_policy: "no_channels"}],
            ["update_view_settings", {web_channel_default_view: "list_of_topics"}],
        ]);

        menu = open_menu();
        app.update((draft) => {
            draft.user_settings.web_left_sidebar_show_channel_folders = false;
            draft.user_settings.web_stream_unreads_count_display_policy = "all_channels";
            draft.user_settings.web_channel_default_view = "channel_feed";
        });
        expect(item(menu, "Group channels by folder")).toBeDefined();
        expect(checked(menu)).toEqual(["All channels", "Channel feed"]);
    });
});

describe("a channel folder's menu", () => {
    function open_folder_menu(): HTMLElement {
        toggle_popover({
            kind: "channel_folder",
            folder_id: 3,
            anchor: anchor!,
            placement: "right-start",
        });
        flush();
        return document.querySelector(".channel-folder-popover")!;
    }

    it("views the folder's channels", () => {
        render_layer();
        const menu = open_folder_menu();
        const view = item(menu, "View channels");
        expect(view.getAttribute("href")).toBe("#channels/all");
        view.addEventListener("click", (event) => {
            event.preventDefault();
        });
        view.click();
        flush();
        expect(folder_filter_request()).toEqual({folder: 3});
        expect(document.querySelector(".channel-folder-popover")).toBeNull();
    });

    it("views only subscribed channels for guests", () => {
        const state = make_app_state();
        state.users[state.current_user_id] = make_user({
            user_id: state.current_user_id,
            is_guest: true,
        });
        render_layer(state);
        expect(item(open_folder_menu(), "View channels").getAttribute("href")).toBe(
            "#channels/subscribed",
        );
    });

    it("offers to manage the folder only to administrators", () => {
        render_layer();
        expect(open_folder_menu().textContent).not.toContain("Manage folder");
    });

    it("opens the folder's settings dialog, which outlives the menu", () => {
        HTMLDialogElement.prototype.showModal = vi.fn(function (this: HTMLDialogElement) {
            this.open = true;
        });
        HTMLDialogElement.prototype.close = vi.fn(function (this: HTMLDialogElement) {
            this.open = false;
        });
        const state = make_app_state({
            settings_data: {
                channel_folders: [
                    {
                        id: 3,
                        name: "Engineering",
                        description: "",
                        rendered_description: "",
                        order: 0,
                        is_archived: false,
                        creator_id: null,
                        date_created: 1,
                    },
                ],
                streams: [],
            },
        });
        state.users[state.current_user_id] = make_user({
            user_id: state.current_user_id,
            role: 200,
        });
        const app = render_layer(state);
        item(open_folder_menu(), "Manage folder").click();
        flush();
        expect(document.querySelector(".channel-folder-popover")).toBeNull();
        const dialog = document.querySelector<HTMLDialogElement>("dialog.settings-dialog")!;
        expect(dialog.open).toBe(true);
        expect(dialog.textContent).toContain("Manage channel folder");
        expect(dialog.querySelector<HTMLInputElement>("input")!.value).toBe("Engineering");

        // As the folder goes, so does the dialog.
        app.update((draft) => {
            draft.settings_data["channel_folders"] = [];
        });
        flush();
        expect(document.querySelector("dialog.settings-dialog")).toBeNull();
    });
});

describe("the menu to add channels", () => {
    it("browses channels or creates one", () => {
        render_layer();
        toggle_popover({kind: "add_channels", anchor: anchor!, placement: "right-start"});
        flush();
        const menu = document.querySelector<HTMLElement>(".add-channels-popover")!;
        expect(menu.getAttribute("aria-label")).toBe("Browse or create channels");
        expect(item(menu, "Browse channels").getAttribute("href")).toBe("#channels/available");
        const create = item(menu, "Create a channel");
        expect(create.getAttribute("href")).toBe("#channels/new");
        create.click();
        flush();
        expect(document.querySelector(".add-channels-popover")).toBeNull();
    });
});
