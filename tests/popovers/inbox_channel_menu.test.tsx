import {flush} from "solid-js";
import {afterEach, beforeAll, describe, expect, it, vi} from "vitest";

import {InboxView} from "../../src/inbox/inbox_ui.tsx";
import {channel_popover_data} from "../../src/popovers/channel_popover_data.ts";
import {PopoverLayer} from "../../src/popovers/popover_layer.tsx";
import {close_popover} from "../../src/popovers/popover_state.ts";
import type {AppState} from "../../src/state/types.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_channel} from "../fixtures/example_channel.ts";
import {stub_popover_api} from "../fixtures/popover.ts";
import type {RenderedApp} from "../fixtures/render_with_app.tsx";
import {render_with_app} from "../fixtures/render_with_app.tsx";

let rendered: RenderedApp | undefined;

beforeAll(() => {
    stub_popover_api();
    Element.prototype.scrollIntoView = vi.fn();
});

afterEach(() => {
    close_popover();
    flush();
    rendered?.dispose();
    rendered = undefined;
    localStorage.clear();
});

function make_state(): AppState {
    return make_app_state({
        channels: {9: make_channel({stream_id: 9, name: "Denmark"})},
        unread_message_ids: {1: true},
        unread_channel_messages: {1: {stream_id: 9, topic: "lunch"}},
    });
}

function render_inbox(state = make_state()): RenderedApp {
    rendered = render_with_app(
        () => (
            <>
                <InboxView />
                <PopoverLayer />
            </>
        ),
        {state},
    );
    return rendered;
}

function menu_button(app: RenderedApp): HTMLButtonElement {
    return app.container.querySelector<HTMLButtonElement>(
        ":scope .inbox-channel-group .inbox-channel-menu-button",
    )!;
}

function labels(app: RenderedApp): string[] {
    return [...app.container.querySelectorAll(":scope .popover-menu .popover-menu-item-label")].map(
        (label) => label.textContent,
    );
}

describe("channel_popover_data", () => {
    it("offers both of a channel's views from Inbox, whatever the default", () => {
        const state = make_state();
        const channel = state.channels[9]!;
        for (const view of ["channel_feed", "list_of_topics"] as const) {
            state.user_settings.web_channel_default_view = view;
            const from_sidebar = channel_popover_data(state, channel);
            expect(from_sidebar.show_go_to_channel_feed).toBe(view !== "channel_feed");
            expect(from_sidebar.show_go_to_list_of_topics).toBe(view !== "list_of_topics");
            const from_inbox = channel_popover_data(state, channel, "inbox");
            expect(from_inbox.show_go_to_channel_feed).toBe(true);
            expect(from_inbox.show_go_to_list_of_topics).toBe(true);
        }
        channel.topics_policy = "empty_topic_only";
        const from_inbox = channel_popover_data(state, channel, "inbox");
        expect(from_inbox.show_go_to_channel_feed).toBe(false);
        expect(from_inbox.show_go_to_list_of_topics).toBe(false);
    });
});

describe("Inbox channel menu", () => {
    it("opens the channel's menu from its header, with both views", () => {
        const state = make_state();
        state.user_settings.web_channel_default_view = "list_of_topics";
        const app = render_inbox(state);
        const button = menu_button(app);
        expect(button.getAttribute("aria-label")).toBe("Channel actions");
        expect(button.getAttribute("aria-expanded")).toBe("false");
        // The direct messages header has no channel menu.
        expect(app.container.querySelectorAll(".inbox-channel-menu-button")).toHaveLength(1);

        button.click();
        flush();
        expect(button.getAttribute("aria-expanded")).toBe("true");
        expect(app.container.querySelector(".channel-popover-name")!.textContent).toBe("Denmark");
        expect(labels(app)).toEqual([
            "Mark all messages as read",
            "Go to channel feed",
            "Go to list of topics",
            "Copy link to channel",
            "Channel settings",
            "Pin channel to top",
            "Mute channel",
            "Unsubscribe",
            "Change color",
        ]);
        // The user may not change the channel, so the link leads to
        // their own settings for it.
        expect(
            [...app.container.querySelectorAll(":scope .popover-menu a")]
                .find((link) => link.textContent === "Channel settings")
                ?.getAttribute("href"),
        ).toBe("#channels/9/Denmark/personal");

        // A second click closes it, as in the web app.
        button.click();
        flush();
        expect(app.container.querySelector(".popover-menu")).toBeNull();
        expect(button.getAttribute("aria-expanded")).toBe("false");
    });

    it("acts on the channel", () => {
        const app = render_inbox();
        menu_button(app).click();
        flush();
        const mute = [...app.container.querySelectorAll<HTMLElement>(".popover-menu-item")].find(
            (element) => element.textContent === "Mute channel",
        )!;
        mute.click();
        flush();
        expect(app.actions.calls).toEqual([
            ["set_subscription_property", 9, {property: "is_muted", value: true}],
        ]);
        expect(app.container.querySelector(".popover-menu")).toBeNull();
    });
});
