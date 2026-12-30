// @vitest-environment jsdom

// Zulip's web/src/navigate.ts and message_viewport.ts have no unit
// tests of their own. These check the keys against a feed whose
// layout is made up here, since jsdom has none.

import {createRoot, flush} from "solid-js";
import type {Mock} from "vitest";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import type {
    FeedNavigation,
    FeedNavigationOptions,
    NavigableList,
} from "../../src/message_feed/feed_navigation.ts";
import {create_feed_navigation} from "../../src/message_feed/feed_navigation.ts";
import type {FeedSelection} from "../../src/message_feed/message_selection.ts";
import {feed_selection} from "../../src/message_feed/message_selection.ts";
import {make_app_state} from "../fixtures/app_state.ts";

const VIEWPORT_HEIGHT = 600;
const HEADER_HEIGHT = 40;
const ROW_HEIGHT = 100;

type FakeFeed = {
    navigation: FeedNavigation;
    selection: FeedSelection;
    // How far the list is scrolled, and to where at most.
    offset: () => number;
    max_offset: number;
    scroll_to: (offset: number) => void;
    options: FeedNavigationOptions;
    mark_as_read: Mock<FeedNavigationOptions["mark_as_read"]>;
    process_visible: Mock<() => void>;
    announce_selection: Mock<() => void>;
    stop_positioning: Mock<() => void>;
    scroll_to_index: Mock;
    // Draws or removes the row of a message.
    set_drawn: (message_id: number, drawn: boolean) => void;
};

let dispose: (() => void) | undefined;

beforeEach(() => {
    vi.useFakeTimers();
});

afterEach(() => {
    dispose?.();
    dispose = undefined;
    document.body.replaceChildren();
    vi.useRealTimers();
});

function set_rect(element: Element, rect: () => {top: number; height: number}): void {
    element.getBoundingClientRect = () => {
        const {top, height} = rect();
        return new DOMRect(0, top, 800, height);
    };
}

// A feed of messages 1, 2 and so on, below a recipient header that
// sticks to the top.
function make_feed(
    options: {
        heights?: number[];
        selected_id?: number | undefined;
        has_list?: boolean;
    } & Partial<FeedNavigationOptions> = {},
): FakeFeed {
    const {heights = Array.from({length: 20}, () => ROW_HEIGHT), has_list = true} = options;
    const ids = heights.map((_, index) => index + 1);
    const content_height = heights.reduce((sum, height) => sum + height, HEADER_HEIGHT);
    const max_offset = Math.max(0, content_height - VIEWPORT_HEIGHT);
    const scroll = {offset: 0};
    const scroll_to = (value: number): void => {
        scroll.offset = Math.min(max_offset, Math.max(0, value));
    };

    const root = document.createElement("section");
    const scroller = document.createElement("div");
    scroller.className = "message-feed-list";
    set_rect(scroller, () => ({top: 0, height: VIEWPORT_HEIGHT}));
    const header = document.createElement("div");
    header.className = "recipient-header";
    set_rect(header, () => ({top: 0, height: HEADER_HEIGHT}));
    scroller.append(header);
    const rows = new Map<number, HTMLElement>();
    let top = HEADER_HEIGHT;
    for (const [index, height] of heights.entries()) {
        const row = document.createElement("div");
        row.className = "message-row";
        row.dataset["messageId"] = String(index + 1);
        row.innerHTML =
            '<button class="message-control">Actions</button><button class="message-reaction">1</button><input>';
        const row_top = top;
        set_rect(row, () => ({top: row_top - scroll.offset, height}));
        top += height;
        rows.set(index + 1, row);
        scroller.append(row);
    }
    root.append(scroller);
    document.body.append(root);

    const scroll_to_index = vi.fn();
    const list: NavigableList = {
        get scrollOffset() {
            return scroll.offset;
        },
        scrollSize: content_height,
        viewportSize: VIEWPORT_HEIGHT,
        scrollBy(delta: number) {
            scroll_to(scroll.offset + delta);
        },
        scrollToIndex: scroll_to_index,
    };
    const selection = feed_selection(make_app_state());
    selection.set_selected_id("selected_id" in options ? options.selected_id : 1);
    const mocks = {
        mark_as_read: vi.fn(async () => {
            await Promise.resolve();
        }),
        process_visible: vi.fn(),
        announce_selection: vi.fn(),
        stop_positioning: vi.fn(),
    };
    const navigation_options: FeedNavigationOptions = {
        selection,
        message_ids: () => ids,
        block_index: (message_id) => (ids.includes(message_id) ? message_id : undefined),
        root: () => root,
        list: () => (has_list ? list : undefined),
        has_end: () => true,
        async load_end() {
            await Promise.resolve();
        },
        scroll_to_end(direction) {
            scroll_to(direction === 1 ? max_offset : 0);
        },
        is_place_settling: () => false,
        ...mocks,
        ...options,
    };
    const navigation = createRoot((dispose_root) => {
        dispose = dispose_root;
        return create_feed_navigation(navigation_options);
    });
    flush();
    return {
        navigation,
        selection,
        offset: () => scroll.offset,
        max_offset,
        scroll_to,
        options: navigation_options,
        ...mocks,
        scroll_to_index,
        set_drawn(message_id, drawn) {
            const row = rows.get(message_id)!;
            if (drawn) {
                scroller.append(row);
            } else {
                row.remove();
            }
        },
    };
}

function press(key: string, shift = false): boolean {
    const event = new KeyboardEvent("keydown", {
        key,
        shiftKey: shift,
        bubbles: true,
        cancelable: true,
    });
    (document.activeElement ?? document.body).dispatchEvent(event);
    return event.defaultPrevented;
}

// The page that Page Up and Page Down scroll by.
const PAGE = VIEWPORT_HEIGHT - HEADER_HEIGHT - 55;

describe("the arrow keys and j and k", () => {
    it("select the next and the previous message", () => {
        const feed = make_feed();
        expect(press("ArrowDown")).toBe(true);
        expect(feed.selection.current_id()).toBe(2);
        press("j");
        expect(feed.selection.current_id()).toBe(3);
        press("ArrowUp");
        expect(feed.selection.current_id()).toBe(2);
        press("k");
        expect(feed.selection.current_id()).toBe(1);
        press("k");
        expect(feed.selection.current_id()).toBe(1);
        expect(feed.offset()).toBe(0);
        expect(feed.stop_positioning).toHaveBeenCalledTimes(5);
        expect(feed.announce_selection).toHaveBeenCalledTimes(5);
    });

    it("read the messages that the selection passes going down", () => {
        const feed = make_feed({selected_id: 3});
        press("j");
        expect(feed.mark_as_read.mock.calls).toEqual([[[3], 3]]);
        press("k");
        expect(feed.mark_as_read).toHaveBeenCalledTimes(1);
    });

    it("scroll to a message that is out of view", () => {
        const feed = make_feed({selected_id: 5});
        press("j");
        // The sixth message ends below the screen, and moves to a
        // seventh of the way down.
        const visible_height = VIEWPORT_HEIGHT - HEADER_HEIGHT;
        expect(feed.offset()).toBeCloseTo(5 * ROW_HEIGHT - visible_height / 7);
    });

    it("draw a message that is far away first", () => {
        const feed = make_feed({selected_id: 5});
        feed.set_drawn(6, false);
        press("j");
        expect(feed.selection.current_id()).toBe(6);
        expect(feed.scroll_to_index).toHaveBeenCalledExactlyOnceWith(6, {align: "center"});
        expect(feed.offset()).toBe(0);
        feed.set_drawn(6, true);
        vi.advanceTimersToNextFrame();
        expect(feed.offset()).toBeGreaterThan(0);
    });

    it("page through a tall message before moving on", () => {
        const feed = make_feed({heights: [100, 1200, 100, 100, 600], selected_id: 2});
        press("ArrowDown");
        expect(feed.selection.current_id()).toBe(2);
        expect(feed.offset()).toBe(PAGE);
        press("ArrowDown");
        expect(feed.selection.current_id()).toBe(2);
        expect(feed.offset()).toBe(2 * PAGE);
        press("ArrowDown");
        expect(feed.selection.current_id()).toBe(3);
        press("ArrowUp");
        expect(feed.selection.current_id()).toBe(2);
        const offset = feed.offset();
        press("ArrowUp");
        expect(feed.selection.current_id()).toBe(2);
        expect(feed.offset()).toBe(offset - PAGE);
    });

    it("scroll to a short message that is more than a page away", () => {
        // The first message ends at the bottom of the screen.
        const heights = [VIEWPORT_HEIGHT - HEADER_HEIGHT, 50, 1000, 50];
        const feed = make_feed({heights, selected_id: 1});
        press("j");
        expect(feed.selection.current_id()).toBe(2);
        const visible_height = VIEWPORT_HEIGHT - HEADER_HEIGHT;
        expect(feed.offset()).toBeCloseTo(visible_height - visible_height / 7);
    });

    it("scroll to the end from the newest message", () => {
        const feed = make_feed({selected_id: 20});
        press("ArrowDown");
        expect(feed.selection.current_id()).toBe(20);
        expect(feed.offset()).toBe(feed.max_offset);
        expect(feed.process_visible).toHaveBeenCalledOnce();
    });

    it("take the focus off a control of the message that they leave", () => {
        make_feed({selected_id: 2});
        for (const selector of [".message-control", ".message-reaction"]) {
            for (const key of ["j", "k", "PageDown"]) {
                document.querySelector<HTMLElement>(`[data-message-id="2"] ${selector}`)!.focus();
                press(key);
                expect(document.activeElement).toBe(document.body);
            }
        }
    });

    it("do nothing without a selected message", () => {
        const feed = make_feed({selected_id: undefined});
        press("j");
        expect(feed.selection.current_id()).toBeUndefined();
    });

    it("go to other handlers while the feed shows no messages", () => {
        make_feed({has_list: false});
        expect(press("j")).toBe(false);
        dispose?.();
        make_feed({heights: []});
        expect(press("j")).toBe(false);
    });
});

describe("Page Up, Page Down and Space", () => {
    it("scroll by a page, less a little", () => {
        const feed = make_feed();
        press("PageDown");
        expect(feed.offset()).toBe(PAGE);
        press(" ");
        expect(feed.offset()).toBe(2 * PAGE);
        press("J", true);
        expect(feed.offset()).toBe(feed.max_offset);
        press("PageUp");
        expect(feed.offset()).toBe(feed.max_offset - PAGE);
        press(" ", true);
        press("K", true);
        expect(feed.offset()).toBe(0);
    });

    it("select the newest or oldest message at an end", () => {
        const feed = make_feed({selected_id: 10});
        press("PageUp");
        expect(feed.selection.current_id()).toBe(1);
        expect(feed.process_visible).not.toHaveBeenCalled();
        feed.scroll_to(feed.max_offset);
        press("PageDown");
        expect(feed.selection.current_id()).toBe(20);
        expect(feed.process_visible).toHaveBeenCalledOnce();
    });

    it("leave Space to a focused button", () => {
        const feed = make_feed();
        document.querySelector<HTMLElement>(".message-control")!.focus();
        expect(press(" ")).toBe(false);
        expect(press(" ", true)).toBe(false);
        expect(feed.offset()).toBe(0);
    });
});

it("ignores keys until the feed draws its list", () => {
    const feed = make_feed({selected_id: 3});
    document.querySelector(".message-feed-list")!.remove();
    press("PageDown");
    press("j");
    expect(feed.offset()).toBe(0);
    expect(feed.selection.current_id()).toBe(3);
});

describe("Home and End", () => {
    async function settle(): Promise<void> {
        await vi.advanceTimersByTimeAsync(20);
    }

    it("go to the oldest and newest message", async () => {
        const feed = make_feed({selected_id: 10});
        press("End");
        await settle();
        expect(feed.selection.current_id()).toBe(20);
        expect(feed.offset()).toBe(feed.max_offset);
        expect(feed.process_visible).toHaveBeenCalledOnce();
        press("Home");
        await settle();
        expect(feed.selection.current_id()).toBe(1);
        expect(feed.offset()).toBe(0);
        press("G", true);
        await settle();
        expect(feed.selection.current_id()).toBe(20);
        press("Home");
        feed.navigation.to_bottom();
        await settle();
        expect(feed.selection.current_id()).toBe(20);
    });

    it("load the end of the conversation first", async () => {
        const load_end = vi.fn(async () => {
            await Promise.resolve();
        });
        const feed = make_feed({selected_id: 10, has_end: () => false, load_end});
        press("End");
        expect(load_end).toHaveBeenCalledExactlyOnceWith(1);
        expect(feed.selection.current_id()).toBe(10);
        await settle();
        expect(feed.selection.current_id()).toBe(20);
    });

    it("stay where they are when loading fails", async () => {
        const load_end = vi.fn(async () => {
            await Promise.reject(new Error("offline"));
        });
        const feed = make_feed({selected_id: 10, has_end: () => false, load_end});
        press("End");
        await settle();
        expect(feed.selection.current_id()).toBe(10);
        expect(feed.offset()).toBe(0);
    });

    it("follow only the last key", async () => {
        const feed = make_feed({
            selected_id: 10,
            has_end: (direction) => direction === -1,
        });
        press("End");
        press("Home");
        await settle();
        expect(feed.selection.current_id()).toBe(1);
        expect(feed.offset()).toBe(0);
    });

    it("do nothing in a feed that has gone meanwhile", async () => {
        let has_list = true;
        const feed = make_feed({selected_id: 10, has_end: () => false});
        const {list} = feed.options;
        feed.options.list = () => (has_list ? list() : undefined);
        press("End");
        has_list = false;
        await settle();
        expect(feed.selection.current_id()).toBe(10);
    });
});

describe("select and recenter", () => {
    it("select a message, and scroll to it if asked to", () => {
        const feed = make_feed();
        feed.navigation.select(15, {scroll: false});
        expect(feed.selection.current_id()).toBe(15);
        expect(feed.offset()).toBe(0);
        feed.navigation.select(16, {scroll: true});
        expect(feed.offset()).toBeGreaterThan(0);
    });

    it("show a message without selecting it, and say how far it was", () => {
        const feed = make_feed();
        expect(feed.navigation.recenter(1)).toBe(0);
        const distance = feed.navigation.recenter(15);
        expect(feed.selection.current_id()).toBe(1);
        expect(distance).toBeGreaterThan(0);
        expect(feed.offset()).toBe(distance);
        expect(feed.navigation.recenter(999)).toBeUndefined();
        expect(feed.scroll_to_index).not.toHaveBeenCalled();
    });

    it("do not go back to a message that another one replaced", () => {
        const feed = make_feed();
        feed.set_drawn(15, false);
        feed.navigation.select(15, {scroll: true});
        feed.set_drawn(15, true);
        feed.navigation.select(2, {scroll: false});
        vi.advanceTimersToNextFrame();
        expect(feed.offset()).toBe(0);
    });
});

describe("scrolling", () => {
    it("keeps the selection on the screen", () => {
        const feed = make_feed();
        feed.scroll_to(1000);
        feed.navigation.on_scroll();
        // Once a frame.
        feed.navigation.on_scroll();
        expect(feed.selection.current_id()).toBe(1);
        vi.advanceTimersToNextFrame();
        expect(feed.selection.current_id()).toBe(11);
        expect(feed.mark_as_read.mock.calls).toEqual([[[1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 1]]);
        feed.scroll_to(0);
        feed.navigation.on_scroll();
        vi.advanceTimersToNextFrame();
        vi.advanceTimersToNextFrame();
        expect(feed.selection.current_id()).toBe(6);
    });

    it("takes the focus off a control after a click, but not off a field", () => {
        const feed = make_feed();
        const keeps_focus = (selector: string): boolean => {
            feed.selection.set_selected_id(1);
            const element = document.querySelector<HTMLElement>(
                `[data-message-id="1"] ${selector}`,
            )!;
            element.focus();
            feed.scroll_to(1000);
            feed.navigation.on_scroll();
            vi.advanceTimersToNextFrame();
            expect(feed.selection.current_id()).toBe(11);
            return document.activeElement === element;
        };
        expect(keeps_focus(".message-reaction")).toBe(false);
        expect(keeps_focus("input")).toBe(true);
        // The Tab key may have scrolled the feed.
        document.documentElement.classList.add("keyboard-used");
        expect(keeps_focus(".message-reaction")).toBe(true);
        expect(keeps_focus(".message-control")).toBe(false);
        document.documentElement.classList.remove("keyboard-used");
    });

    it("waits while the feed follows its end", () => {
        let is_place_settling = true;
        const feed = make_feed({is_place_settling: () => is_place_settling});
        feed.scroll_to(1000);
        feed.navigation.on_scroll();
        vi.advanceTimersToNextFrame();
        expect(feed.selection.current_id()).toBe(1);
        is_place_settling = false;
        vi.advanceTimersToNextFrame();
        expect(feed.selection.current_id()).toBe(11);
    });

    it("leaves a feed without a selection alone", () => {
        const feed = make_feed({selected_id: undefined});
        feed.scroll_to(1000);
        feed.navigation.on_scroll();
        vi.advanceTimersToNextFrame();
        expect(feed.selection.current_id()).toBeUndefined();
    });

    it("stops with the feed", () => {
        const feed = make_feed();
        feed.scroll_to(1000);
        feed.navigation.on_scroll();
        dispose?.();
        vi.advanceTimersToNextFrame();
        expect(feed.selection.current_id()).toBe(1);
    });
});

describe("distance_to_follow", () => {
    it("keeps the selected message on the screen", () => {
        const feed = make_feed({selected_id: 3});
        // The third message starts 200px below the header.
        expect(feed.navigation.distance_to_follow({below: 50, moved: 0})).toBe(50);
        expect(feed.navigation.distance_to_follow({below: 500, moved: 0})).toBe(200);
        expect(feed.navigation.distance_to_follow({below: 500, moved: 30})).toBe(230);
    });

    it("does not move without a selected message or a list", () => {
        const feed = make_feed({selected_id: undefined});
        expect(feed.navigation.distance_to_follow({below: 50, moved: 0})).toBe(0);
        document.querySelector(".message-feed-list")!.remove();
        expect(feed.navigation.distance_to_follow({below: 50, moved: 0})).toBe(0);
    });
});

describe("uncover_selected", () => {
    it("scrolls a covered message above the compose box", () => {
        const feed = make_feed({selected_id: 6});
        // It ends 40px below the screen.
        feed.navigation.uncover_selected();
        expect(feed.offset()).toBe(60);
    });

    it("leaves a feed alone whose selected message is in view", () => {
        const feed = make_feed({selected_id: 2});
        feed.navigation.uncover_selected();
        expect(feed.offset()).toBe(0);
        feed.selection.set_selected_id(undefined);
        feed.navigation.uncover_selected();
        expect(feed.offset()).toBe(0);
    });
});
