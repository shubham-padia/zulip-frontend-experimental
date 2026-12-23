import {createSignal, flush} from "solid-js";
import {describe, expect, it, vi} from "vitest";

import {feed_end} from "../../src/message_feed/feed_end.ts";
import {make_app_state} from "../fixtures/app_state.ts";

describe("feed_end", () => {
    it("follows the feed on screen", () => {
        const state = make_app_state();
        const end = feed_end(state);
        expect(feed_end(state)).toBe(end);
        expect(end.is_above_end()).toBe(false);
        // Nothing to scroll.
        end.scroll_to_end();

        const [above_end, set_above_end] = createSignal(true);
        const scroll_first = vi.fn();
        const unregister_first = end.register({
            is_above_end: above_end,
            scroll_to_end: scroll_first,
            offers_next_conversation: () => false,
        });
        flush();
        expect(end.is_above_end()).toBe(true);
        set_above_end(false);
        flush();
        expect(end.is_above_end()).toBe(false);
        end.scroll_to_end();
        expect(scroll_first).toHaveBeenCalledOnce();

        // The next feed mounts before this one goes.
        const scroll_second = vi.fn();
        const unregister_second = end.register({
            is_above_end: () => true,
            scroll_to_end: scroll_second,
            offers_next_conversation: () => false,
        });
        unregister_first();
        flush();
        expect(end.is_above_end()).toBe(true);
        end.scroll_to_end();
        expect(scroll_second).toHaveBeenCalledOnce();

        unregister_second();
        flush();
        expect(end.is_above_end()).toBe(false);
    });
});
