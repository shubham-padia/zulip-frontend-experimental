// @vitest-environment jsdom

import {afterEach, describe, expect, it, vi} from "vitest";

import {load_first_narrow} from "../../src/message_feed/first_narrow.ts";
import {add_unread} from "../../src/state/unread.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {make_fake_actions} from "../fixtures/fake_actions.ts";

afterEach(() => {
    window.location.hash = "";
    window.history.replaceState(null, "");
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

    it("goes back to the message being read when the page is loaded again", async () => {
        window.location.hash = "#feed";
        const narrow = {kind: "combined_feed"} as const;
        const state = make_app_state();
        add_unread(state, 30, {stream_id: 9, topic: "lunch"});
        window.history.replaceState(
            {zulip_message_place: {narrow_key: "combined_feed", message_id: 25, offset: 80}},
            "",
        );
        const actions = make_fake_actions();
        await load_first_narrow({state, actions});
        expect(actions.calls).toEqual([["load_narrow", narrow, 25]]);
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
