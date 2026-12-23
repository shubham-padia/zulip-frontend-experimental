import {createRoot, flush} from "solid-js";
import {afterEach, beforeEach, expect, test, vi} from "vitest";

import {create_feed_reveal} from "../../src/message_feed/feed_reveal.ts";

beforeEach(() => {
    vi.useFakeTimers({toFake: ["requestAnimationFrame", "cancelAnimationFrame"]});
});

afterEach(() => {
    vi.useRealTimers();
});

function place(element: HTMLElement, top: number, height: number): void {
    vi.spyOn(element, "getBoundingClientRect").mockReturnValue(new DOMRect(0, top, 100, height));
}

// A list that is 500px high, with one block.
function make_list(): {scroller: HTMLElement; block: HTMLElement} {
    const scroller = document.createElement("div");
    const content = document.createElement("div");
    const block = document.createElement("div");
    content.append(block);
    scroller.append(content);
    place(scroller, 0, 500);
    return {scroller, block};
}

function reveal_of(scroller: HTMLElement): {
    is_shown: () => boolean;
    show_once_still: () => void;
    dispose: () => void;
} {
    return createRoot((dispose) => ({...create_feed_reveal(() => scroller), dispose}));
}

function next_frame(): void {
    vi.advanceTimersToNextFrame();
    flush();
}

test("the messages show once they stay in their place", () => {
    const {scroller, block} = make_list();
    const {is_shown, show_once_still, dispose} = reveal_of(scroller);
    place(block, 300, 50);
    next_frame();
    expect(is_shown()).toBe(false);

    show_once_still();
    show_once_still();
    next_frame();
    place(block, 200, 50);
    next_frame();
    expect(is_shown()).toBe(false);
    next_frame();
    expect(is_shown()).toBe(true);
    dispose();
});

test("messages that are not measured yet, or not in view, don't show", () => {
    const {scroller, block} = make_list();
    const {is_shown, show_once_still, dispose} = reveal_of(scroller);
    place(block, 200, 50);
    block.style.visibility = "hidden";
    show_once_still();
    next_frame();
    next_frame();
    next_frame();
    expect(is_shown()).toBe(false);

    block.style.visibility = "";
    place(block, 800, 50);
    next_frame();
    next_frame();
    expect(is_shown()).toBe(false);

    place(block, 200, 50);
    next_frame();
    next_frame();
    expect(is_shown()).toBe(true);
    dispose();
});

test("messages that keep moving show after a while", () => {
    const {scroller, block} = make_list();
    const {is_shown, show_once_still, dispose} = reveal_of(scroller);
    show_once_still();
    for (let frame = 0; frame < 19; frame += 1) {
        place(block, frame, 50);
        next_frame();
    }
    expect(is_shown()).toBe(false);
    next_frame();
    expect(is_shown()).toBe(true);
    dispose();
});

test("a feed that closes stops looking", () => {
    const {scroller, block} = make_list();
    const {is_shown, show_once_still, dispose} = reveal_of(scroller);
    place(block, 200, 50);
    show_once_still();
    dispose();
    next_frame();
    next_frame();
    expect(is_shown()).toBe(false);
});
