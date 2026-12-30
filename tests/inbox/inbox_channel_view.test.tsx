import {flush} from "solid-js";
import {afterEach, beforeAll, describe, expect, it, vi} from "vitest";

import {INBOX_CHANNEL_FILTERS_KEY, InboxChannelView} from "../../src/inbox/inbox_channel_view.tsx";
import type {AppState} from "../../src/state/types.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_channel, make_channel_info} from "../fixtures/example_channel.ts";
import {make_user_topics} from "../fixtures/example_user_topic.ts";
import {stub_fetch_routes, success_response} from "../fixtures/fetch.ts";
import {stub_popover_api} from "../fixtures/popover.ts";
import type {RenderedApp} from "../fixtures/render_with_app.tsx";
import {render_with_app} from "../fixtures/render_with_app.tsx";

let rendered: RenderedApp | undefined;

beforeAll(() => {
    stub_popover_api();
});

afterEach(() => {
    rendered?.dispose();
    rendered = undefined;
    localStorage.clear();
    vi.unstubAllGlobals();
});

function make_state(): AppState {
    return make_app_state({
        channels: {
            9: make_channel({stream_id: 9, name: "Denmark"}),
            10: make_channel({stream_id: 10, name: "Verona", is_muted: true}),
        },
        unsubscribed_channels: {20: make_channel_info({stream_id: 20, name: "Rome"})},
        topics: {
            9: [
                {topic: "lunch", max_message_id: 3},
                {topic: "plays", max_message_id: 2},
                {topic: "castle", max_message_id: 1},
            ],
            10: [{topic: "balcony", max_message_id: 4}],
        },
        unread_message_ids: {3: true},
        unread_channel_messages: {3: {stream_id: 9, topic: "lunch"}},
        user_topics: make_user_topics({9: {plays: "muted"}}),
    });
}

function render_view(
    channel_id: number,
    options: {fetch_channel_topics?: () => Promise<void>; state?: AppState} = {},
): RenderedApp {
    rendered = render_with_app(() => <InboxChannelView channel_id={channel_id} />, {
        state: options.state ?? make_state(),
        actions: {
            fetch_channel_topics:
                options.fetch_channel_topics ??
                (async () => {
                    await Promise.resolve();
                }),
        },
    });
    return rendered;
}

function texts(container: HTMLElement, selector: string): string[] {
    return [...container.querySelectorAll(selector)].map((element) => element.textContent);
}

function input(element: HTMLInputElement, value: string): void {
    element.value = value;
    element.dispatchEvent(new Event("input", {bubbles: true}));
    flush();
}

async function settle(): Promise<void> {
    await vi.waitFor(() => {
        expect(document.querySelector(".inbox-loading")).toBeNull();
    });
}

describe("InboxChannelView", () => {
    it("lists the channel's topics, without muted topics", async () => {
        const {container} = render_view(9);
        await settle();
        expect(texts(container, ".inbox-row-name")).toEqual(["lunch", "castle"]);
        expect(texts(container, ".view-unread-count")).toEqual(["1"]);
        expect(
            container.querySelector<HTMLAnchorElement>(".inbox-row-link")?.getAttribute("href"),
        ).toBe("#narrow/channel/9-Denmark/topic/lunch/with/3");
    });

    it("shows a muted channel's topics", async () => {
        const {container} = render_view(10);
        await settle();
        expect(texts(container, ".inbox-row-name")).toEqual(["balcony"]);
    });

    it("shows the known topics until the server's list arrives", async () => {
        const request = Promise.withResolvers<undefined>();
        const {container, update} = render_view(9, {
            fetch_channel_topics: async () => request.promise,
        });
        expect(container.querySelector(".inbox-loading")?.textContent).toBe("Loading…");
        expect(texts(container, ".inbox-row-name")).toEqual(["lunch", "castle"]);
        update((draft) => {
            draft.topics[9] = [];
        });
        // No empty text while loading.
        expect(container.querySelector(".centered-page")).toBeNull();
        request.resolve(undefined);
        await settle();
        expect(container.querySelector(".centered-page-title")?.textContent).toBe(
            "There are no topics in this view.",
        );
    });

    it("keeps each channel's filter and search", async () => {
        const {container, state} = render_view(9);
        await settle();
        const search = container.querySelector<HTMLInputElement>(".filter-field-input")!;
        input(search, "zzz");
        expect(container.querySelector(".centered-page-title")?.textContent).toBe(
            "No topics match your filters.",
        );
        input(search, "cas");
        expect(texts(container, ".inbox-row-name")).toEqual(["castle"]);
        rendered?.dispose();

        localStorage.setItem(INBOX_CHANNEL_FILTERS_KEY, JSON.stringify({9: "all_topics"}));
        const again = render_view(9, {state}).container;
        await settle();
        expect(again.querySelector<HTMLInputElement>(".filter-field-input")?.value).toBe("cas");
        input(again.querySelector<HTMLInputElement>(".filter-field-input")!, "");
        expect(texts(again, ".inbox-row-name")).toEqual(["lunch", "plays", "castle"]);

        // Picking a filter saves it for the channel.
        again.querySelector<HTMLElement>(".topics-filter-button")!.click();
        flush();
        expect(texts(again, ".popover-choice-description")).toContain("Includes muted topics");
        [...again.querySelectorAll<HTMLButtonElement>(".popover-choice")][0]!.click();
        flush();
        expect(texts(again, ".inbox-row-name")).toEqual([]);
        expect(JSON.parse(localStorage.getItem(INBOX_CHANNEL_FILTERS_KEY)!)).toEqual({
            9: "followed_topics",
        });
    });

    it("offers to undo a search or filter that leaves no topics", async () => {
        const state = make_state();
        state.topics[9] = [{topic: "plays", max_message_id: 2}];
        const {container} = render_view(9, {state});
        await settle();
        const click_step = (text: string): void => {
            [...container.querySelectorAll<HTMLButtonElement>(":scope .centered-page button")]
                .find((button) => button.textContent === text)!
                .click();
            flush();
        };
        const search = container.querySelector<HTMLInputElement>(".filter-field-input")!;
        input(search, "zzz");
        click_step("Clear filter");
        expect(search.value).toBe("");
        expect(container.querySelector(".centered-page-title")?.textContent).toBe(
            "There are no topics in this view.",
        );
        // The only topic is muted.
        click_step("Show all topics");
        expect(texts(container, ".inbox-row-name")).toEqual(["plays"]);
        expect(container.querySelector(".centered-page")).toBeNull();
    });

    it("focuses its search with y, and keeps Shift+M on its rows", async () => {
        const {container, actions} = render_view(9);
        await settle();
        const row = container.querySelector<HTMLElement>(".inbox-row-link")!;
        row.focus();
        row.dispatchEvent(new KeyboardEvent("keydown", {key: "y", bubbles: true}));
        flush();
        expect(document.activeElement).toBe(container.querySelector(".filter-field-input"));
        expect(window.location.hash).toBe("");
        row.dispatchEvent(new KeyboardEvent("keydown", {key: "M", shiftKey: true, bubbles: true}));
        await vi.waitFor(() => {
            expect(actions.calls).toContainEqual([
                "set_topic_visibility_policy",
                9,
                "lunch",
                "muted",
            ]);
        });
    });

    it("fetches the topics of a channel the user is not subscribed to", async () => {
        stub_fetch_routes({
            "/json/users/me/20/topics": () =>
                success_response({topics: [{name: "forum", max_id: 30}]}),
        });
        const {container} = render_view(20);
        await settle();
        expect(texts(container, ".inbox-row-name")).toEqual(["forum"]);
    });

    it("lists the topics of an archived channel, without visibility buttons", async () => {
        stub_fetch_routes({
            "/json/users/me/13/topics": () =>
                success_response({topics: [{name: "old", max_id: 30}]}),
        });
        const state = make_state();
        state.archived_channels = {
            13: make_channel({stream_id: 13, name: "Elsinore", is_archived: true}),
        };
        const {container} = render_view(13, {state});
        await settle();
        expect(texts(container, ".inbox-row-name")).toEqual(["old"]);
        expect(
            container.querySelector(".visibility-policy-button:not(.view-topic-menu-button)"),
        ).toBeNull();
    });

    it("has no visibility buttons for a spectator", async () => {
        stub_fetch_routes({
            "/json/users/me/9/topics": () =>
                success_response({topics: [{name: "old", max_id: 30}]}),
        });
        const state = make_state();
        state.is_spectator = true;
        const {container} = render_view(9, {state});
        await settle();
        expect(container.querySelector(".inbox-row-name")).not.toBeNull();
        expect(
            container.querySelector(".visibility-policy-button:not(.view-topic-menu-button)"),
        ).toBeNull();
    });

    it("shows the topics known when fetching fails", async () => {
        const {container} = render_view(9, {
            async fetch_channel_topics() {
                await Promise.resolve();
                throw new Error("offline");
            },
        });
        await settle();
        expect(texts(container, ".inbox-row-name")).toEqual(["lunch", "castle"]);
    });

    it("says when the channel cannot be found", () => {
        for (const channel_id of [-1, 404]) {
            const {container, dispose} = render_view(channel_id);
            expect(container.querySelector(".centered-page-title")?.textContent).toBe(
                "This channel doesn't exist, or you are not allowed to view it.",
            );
            dispose();
        }
        rendered = undefined;
    });
});
