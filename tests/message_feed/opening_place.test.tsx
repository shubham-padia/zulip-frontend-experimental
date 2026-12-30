import {createRoot} from "solid-js";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {
    create_place_keeper,
    id_that_keeps_place,
    message_offset,
    open_next_feed_at,
    open_next_feed_at_shown_message,
    recipient_header_height_px,
    take_opening_place,
} from "../../src/message_feed/opening_place.ts";
import type {MessagePlace} from "../../src/message_feed/opening_place.ts";
import type {Narrow} from "../../src/narrow_url.ts";
import type {AppState} from "../../src/state/types.ts";
import {add_unread} from "../../src/state/unread.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_fake_actions} from "../fixtures/fake_actions.ts";
import {make_narrow_messages} from "../fixtures/feed_state.ts";
import {stub_media_queries} from "../fixtures/media_query.ts";

const lunch: Narrow = {kind: "topic", channel_id: 9, topic: "lunch"};
const dinner: Narrow = {kind: "topic", channel_id: 9, topic: "dinner"};
const feed: Narrow = {kind: "combined_feed"};

function take(state: AppState, narrow: Narrow, linked_id?: number): MessagePlace | undefined {
    return take_opening_place(state, narrow, linked_id);
}

beforeEach(() => {
    vi.useFakeTimers();
});

afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    window.location.hash = "";
    window.history.replaceState(null, "");
    document.body.replaceChildren();
});

describe("take_opening_place", () => {
    it("opens the next feed of the narrow at a place, once", () => {
        const state = make_app_state();
        open_next_feed_at(dinner, {message_id: 2, offset: 90});
        expect(take(state, dinner)).toEqual({message_id: 2, offset: 90});
        expect(take(state, dinner)).toBeUndefined();
        open_next_feed_at(dinner, {message_id: 2});
        expect(take(state, lunch)).toBeUndefined();
        expect(take(state, dinner)).toBeUndefined();
    });

    it("opens at an earlier unread message instead, unless a link names one", () => {
        const state = make_app_state();
        add_unread(state, 5, {stream_id: 9, topic: "lunch"});
        open_next_feed_at(lunch, {message_id: 8, offset: 90});
        expect(take(state, lunch)).toEqual({message_id: 5});
        open_next_feed_at(lunch, {message_id: 4, offset: 90});
        expect(take(state, lunch)).toEqual({message_id: 4, offset: 90});
        open_next_feed_at(lunch, {message_id: 8, offset: 90});
        expect(take(state, lunch, 7)).toEqual({message_id: 8, offset: 90});
    });
});

it("keeps the place at a message that the server knows", () => {
    expect(id_that_keeps_place([3, 5, 5.01, 6], 5.01)).toBe(5);
    expect(id_that_keeps_place([3, 5, 5.01, 6], 6)).toBe(6);
    expect(id_that_keeps_place([5.01], 5.01)).toBeUndefined();
});

describe("create_place_keeper", () => {
    function keep(
        state: AppState,
        narrow: Narrow,
        current_place: () => MessagePlace | undefined,
    ): {place_changed: () => void; dispose: () => void} {
        return createRoot((dispose) => ({
            ...create_place_keeper({state, narrow, current_place}),
            dispose,
        }));
    }

    it("keeps the place in the history entry, at most twice a second", () => {
        const state = make_app_state();
        window.history.replaceState({zulip_history_depth: 3}, "");
        let place: MessagePlace | undefined = {message_id: 5, offset: 10};
        const keeper = keep(state, lunch, () => place);
        keeper.place_changed();
        expect(take(state, lunch)).toEqual(place);
        expect(window.history.state).toMatchObject({zulip_history_depth: 3});
        place = {message_id: 6, offset: 20};
        keeper.place_changed();
        keeper.place_changed();
        expect(take(state, lunch)?.message_id).toBe(5);
        vi.advanceTimersByTime(500);
        expect(take(state, lunch)).toEqual(place);
        // A feed that has not settled keeps the last place.
        vi.advanceTimersByTime(500);
        place = undefined;
        keeper.place_changed();
        expect(take(state, lunch)?.message_id).toBe(6);
        keeper.dispose();
    });

    it("saves a waiting change before a key can leave the view, within limits", () => {
        const state = make_app_state();
        let place: MessagePlace = {message_id: 5, offset: 10};
        const keeper = keep(state, lunch, () => place);
        keeper.place_changed();
        place = {message_id: 6, offset: 20};
        keeper.place_changed();
        window.dispatchEvent(new KeyboardEvent("keydown", {key: "s"}));
        expect(take(state, lunch)).toEqual(place);
        for (let id = 7; id < 200; id += 1) {
            place = {message_id: id, offset: 20};
            keeper.place_changed();
            window.dispatchEvent(new KeyboardEvent("keydown", {key: "j"}));
        }
        expect(take(state, lunch)?.message_id).toBeLessThan(90);
        vi.advanceTimersByTime(30_000);
        keeper.place_changed();
        expect(take(state, lunch)).toEqual(place);
        keeper.dispose();
    });

    it("leaves the history entry of an overlay alone", () => {
        const state = make_app_state();
        const keeper = keep(state, lunch, () => ({message_id: 5, offset: 10}));
        window.location.hash = "#settings/profile";
        window.history.replaceState(null, "");
        keeper.place_changed();
        expect(window.history.state).toBeNull();
        keeper.dispose();
    });

    it("keeps the combined feed's place while it is the home view", () => {
        const state = make_app_state();
        state.narrows["combined_feed"] = make_narrow_messages({message_ids: [3, 5, 8]});
        const keeper = keep(state, feed, () => ({message_id: 5, offset: 10}));
        keeper.place_changed();
        keeper.dispose();
        window.history.replaceState(null, "");
        state.user_settings.web_home_view = "all_messages";
        expect(take(state, feed)).toEqual({message_id: 5, offset: 10});
        // Even with an earlier unread message, unless it is not loaded.
        add_unread(state, 3, {stream_id: 9, topic: "lunch"});
        expect(take(state, feed)?.message_id).toBe(5);
        add_unread(state, 2, {stream_id: 9, topic: "lunch"});
        expect(take(state, feed)).toBeUndefined();
        state.user_settings.web_home_view = "inbox";
        expect(take(state, feed)).toBeUndefined();
    });
});

describe("open_next_feed_at_shown_message", () => {
    function draw_row(top: number): void {
        document.body.innerHTML =
            '<div class="message-feed-list"><div data-message-id="5"></div></div>';
        const list = document.querySelector(".message-feed-list")!;
        const row = document.querySelector("[data-message-id]")!;
        vi.spyOn(list, "clientHeight", "get").mockReturnValue(500);
        vi.spyOn(list, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 40, 300, 500));
        vi.spyOn(row, "getBoundingClientRect").mockReturnValue(new DOMRect(0, top, 300, 60));
    }

    function offset_after_opening(top: number, narrow: Narrow = feed): number | undefined {
        const state = make_app_state();
        draw_row(top);
        open_next_feed_at_shown_message({state, actions: make_fake_actions()}, narrow, 5);
        return take(state, narrow)?.offset;
    }

    it("keeps the message where it is, or below the header", () => {
        expect(offset_after_opening(340)).toBe(300);
        expect(message_offset(5)).toBe(300);
        expect(offset_after_opening(45)).toBe(44);
        expect(offset_after_opening(535)).toBe(44);
        // A conversation's header is above its feed.
        expect(offset_after_opening(45, lunch)).toBe(5);
        expect(offset_after_opening(535, lunch)).toBe(0);
        document.body.replaceChildren();
        expect(message_offset(5)).toBeUndefined();
    });

    it("knows the header's height at the user's font size", () => {
        const state = make_app_state();
        expect(recipient_header_height_px(state, feed)).toBe(44);
        expect(recipient_header_height_px(state, lunch)).toBe(0);
        state.settings_data = {user_settings: {web_font_size_px: 20}};
        expect(recipient_header_height_px(state, feed)).toBeCloseTo(44 * (19 / 15));
        stub_media_queries(400);
        expect(recipient_header_height_px(state, feed)).toBeCloseTo(54 * (19 / 15));
    });

    it("reads the message, where the setting allows it", () => {
        const state = make_app_state();
        add_unread(state, 5, {stream_id: 9, topic: "lunch"});
        const actions = make_fake_actions();
        state.user_settings.web_mark_read_on_scroll_policy = "conversation_only";
        open_next_feed_at_shown_message({state, actions}, {kind: "channel", channel_id: 9}, 5);
        expect(actions.calls).toEqual([]);
        open_next_feed_at_shown_message({state, actions}, lunch, 5);
        expect(actions.calls).toEqual([["mark_as_read", [5]]]);
    });
});
