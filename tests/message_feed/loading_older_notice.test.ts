import {createRoot, createSignal, flush} from "solid-js";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {create_loading_older_notice} from "../../src/message_feed/loading_older_notice.ts";

beforeEach(() => {
    vi.useFakeTimers();
});

afterEach(() => {
    vi.useRealTimers();
});

function setup(): {
    shown: () => boolean;
    set_loading: (value: boolean) => void;
    set_at_top: (value: boolean) => void;
    dispose: () => void;
} {
    const [is_loading, set_loading] = createSignal(false);
    const [is_at_top, set_at_top] = createSignal(false);
    return createRoot((dispose) => {
        const shown = create_loading_older_notice({is_loading, is_at_top});
        return {
            shown() {
                flush();
                return shown();
            },
            set_loading(value) {
                set_loading(value);
                flush();
            },
            set_at_top(value) {
                set_at_top(value);
                flush();
            },
            dispose,
        };
    });
}

describe("create_loading_older_notice", () => {
    it("shows only while the start of the feed is in view", () => {
        const notice = setup();
        notice.set_loading(true);
        expect(notice.shown()).toBe(false);
        notice.set_at_top(true);
        expect(notice.shown()).toBe(true);
        notice.set_at_top(false);
        expect(notice.shown()).toBe(false);
        notice.dispose();
    });

    it("stays long enough to be read", () => {
        const notice = setup();
        notice.set_at_top(true);
        notice.set_loading(true);
        vi.advanceTimersByTime(100);
        notice.set_loading(false);
        vi.advanceTimersByTime(649);
        expect(notice.shown()).toBe(true);
        vi.advanceTimersByTime(1);
        expect(notice.shown()).toBe(false);

        // Another load in that time keeps it.
        notice.set_loading(true);
        notice.set_loading(false);
        vi.advanceTimersByTime(700);
        notice.set_loading(true);
        vi.advanceTimersByTime(700);
        expect(notice.shown()).toBe(true);
        // By now it was shown long enough.
        notice.set_loading(false);
        expect(notice.shown()).toBe(false);
        notice.dispose();
    });

    it("goes at once when the user scrolls away after a load", () => {
        const notice = setup();
        notice.set_at_top(true);
        notice.set_loading(true);
        notice.set_loading(false);
        expect(notice.shown()).toBe(true);
        notice.set_at_top(false);
        expect(notice.shown()).toBe(false);
        notice.dispose();
    });
});
