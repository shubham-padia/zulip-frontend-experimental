import {afterEach, describe, expect, it, vi} from "vitest";

import {load_first_narrow} from "../../src/message_feed/first_narrow.ts";
import {take_pending_selection} from "../../src/message_feed/follow_moved_messages.ts";
import {add_unread} from "../../src/state/unread.ts";
import {save_reading_place} from "../../src/storage/reading_place_storage.ts";
import {make_app_state, make_fake_actions} from "../fixtures/app_state.ts";

afterEach(() => {
    window.location.hash = "";
});

describe("load_first_narrow", () => {
    it("loads the narrow at its first unread message", async () => {
        window.location.hash = "#feed";
        const state = make_app_state();
        add_unread(state, 30, {stream_id: 9, topic: "lunch"});
        const actions = make_fake_actions();
        await load_first_narrow({state, actions});
        expect(actions.calls).toEqual([["load_narrow", {kind: "combined_feed"}, 30]]);
    });

    it("loads the newest messages of a narrow with nothing unread", async () => {
        window.location.hash = "#feed";
        const actions = make_fake_actions();
        await load_first_narrow({state: make_app_state(), actions});
        expect(actions.calls).toEqual([["load_narrow", {kind: "combined_feed"}]]);
    });

    it("goes back to the message being read when the page reloaded itself", async () => {
        window.location.hash = "#feed";
        const narrow = {kind: "combined_feed"} as const;
        const state = make_app_state();
        add_unread(state, 30, {stream_id: 9, topic: "lunch"});
        save_reading_place({hash: "#feed", message_id: 25});
        const actions = make_fake_actions();
        await load_first_narrow({state, actions});
        expect(take_pending_selection(narrow)).toBe(25);
        // Only once, so that a later load opens as usual.
        await load_first_narrow({state, actions});
        expect(take_pending_selection(narrow)).toBeUndefined();
        // Another view leaves the message alone.
        save_reading_place({hash: "#narrow/is/starred", message_id: 25});
        await load_first_narrow({state, actions});
        expect(actions.calls).toEqual([
            ["load_narrow", narrow, 25],
            ["load_narrow", narrow, 30],
            ["load_narrow", narrow, 30],
        ]);
    });

    it("leaves a failure to the feed", async () => {
        window.location.hash = "#feed";
        const actions = {
            ...make_fake_actions(),
            load_narrow: vi.fn().mockRejectedValue(new Error("failed")),
        };
        await load_first_narrow({state: make_app_state(), actions});
        expect(actions.load_narrow).toHaveBeenCalledTimes(1);
    });

    it("loads nothing for a view without a feed", async () => {
        window.location.hash = "#recent";
        const actions = make_fake_actions();
        await load_first_narrow({state: make_app_state(), actions});
        expect(actions.calls).toEqual([]);
    });
});
