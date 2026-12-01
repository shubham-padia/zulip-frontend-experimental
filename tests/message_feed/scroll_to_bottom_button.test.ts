import {createRoot, flush} from "solid-js";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {create_scroll_to_bottom_button} from "../../src/message_feed/scroll_to_bottom_button.ts";

beforeEach(() => {
    vi.useFakeTimers();
});

afterEach(() => {
    vi.useRealTimers();
});

function setup(hovered: {value: boolean}): ReturnType<typeof create_scroll_to_bottom_button> {
    return createRoot(() => create_scroll_to_bottom_button({is_hovered: () => hovered.value}));
}

function shown(button: ReturnType<typeof create_scroll_to_bottom_button>): boolean {
    flush();
    return button.shown();
}

describe("create_scroll_to_bottom_button", () => {
    it("shows when the user scrolls up, and hides at the bottom", () => {
        const button = setup({value: false});
        button.update(true);
        expect(shown(button)).toBe(false);
        button.note_user_scroll(true);
        expect(shown(button)).toBe(true);
        button.update(false);
        expect(shown(button)).toBe(false);
        button.note_user_scroll(true);
        button.note_user_scroll(false);
        expect(shown(button)).toBe(false);
    });

    it("hides a few seconds after scrolling, unless hovered", () => {
        const hovered = {value: true};
        const button = setup(hovered);
        button.note_user_scroll(true);
        button.update(true);
        vi.advanceTimersByTime(3000);
        expect(shown(button)).toBe(true);
        hovered.value = false;
        vi.advanceTimersByTime(2999);
        expect(shown(button)).toBe(true);
        vi.advanceTimersByTime(1);
        expect(shown(button)).toBe(false);
    });

    it("hides when asked, and stops its timer when disposed", () => {
        const button = setup({value: false});
        button.note_user_scroll(true);
        button.hide();
        expect(shown(button)).toBe(false);
        button.note_user_scroll(true);
        button.dispose();
        vi.advanceTimersByTime(10_000);
        expect(shown(button)).toBe(true);
    });
});
