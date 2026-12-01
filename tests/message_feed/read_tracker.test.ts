import {afterEach, beforeEach, expect, it, vi} from "vitest";

import {create_read_tracker} from "../../src/message_feed/read_tracker.ts";
import {
    install_fake_intersection_observer,
    observed_count,
    report_late_entry,
    set_visibility,
} from "../fixtures/fake_intersection.ts";

let has_focus = true;
let unread: Set<number>;
let calls: number[][];
let fail = false;
let can_mark = true;
let not_marked = 0;
let newest_loaded: number[] | undefined;

beforeEach(() => {
    vi.useFakeTimers();
    install_fake_intersection_observer();
    has_focus = true;
    fail = false;
    can_mark = true;
    not_marked = 0;
    newest_loaded = undefined;
    unread = new Set([1, 2, 3, 4]);
    calls = [];
    vi.spyOn(document, "hasFocus").mockImplementation(() => has_focus);
});

afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
});

// As the data layer does: messages count as read at once, and are
// unread again if the request fails.
const feed_options = {
    can_mark_messages_read: () => can_mark,
    on_unread_not_marked() {
        not_marked += 1;
    },
    newest_loaded_ids: () => newest_loaded,
};

function make_tracker(): ReturnType<typeof create_read_tracker> {
    return create_read_tracker({
        ...feed_options,
        is_unread: (id) => unread.has(id),
        async mark_as_read(ids) {
            calls.push(ids);
            for (const id of ids) {
                unread.delete(id);
            }
            await Promise.resolve();
            if (fail) {
                for (const id of ids) {
                    unread.add(id);
                }
                throw new Error("network");
            }
        },
    });
}

function rows(count: number): HTMLElement[] {
    return Array.from({length: count}, () => document.createElement("div"));
}

it("marks the unread messages on screen as read, in one batch", async () => {
    const tracker = make_tracker();
    const [a, b, c, d] = rows(4);
    tracker.observe(a!, 1);
    tracker.observe(b!, 2);
    tracker.observe(c!, 3);
    tracker.observe(d!, 5);
    set_visibility([
        [a!, 1],
        [b!, 0.6],
        [c!, 0.2],
        [d!, 1],
    ]);
    expect(calls).toEqual([]);
    await vi.advanceTimersByTimeAsync(200);
    // Message 3 is barely on screen, and message 5 is already read.
    expect(calls).toEqual([[1, 2]]);

    // Already requested messages are not sent again.
    set_visibility([[c!, 1]]);
    await vi.advanceTimersByTimeAsync(200);
    expect(calls).toEqual([[1, 2], [3]]);
    tracker.dispose();
});

it("counts a tall message as seen once enough of it is on screen", async () => {
    const tracker = make_tracker();
    const [a] = rows(1);
    tracker.observe(a!, 1);
    set_visibility([[a!, 0.1, 2000]]);
    await vi.advanceTimersByTimeAsync(200);
    expect(calls).toEqual([[1]]);
    tracker.dispose();
});

it("ignores messages scrolled past before the delay ends", async () => {
    const tracker = make_tracker();
    const [a, b] = rows(2);
    tracker.observe(a!, 1);
    tracker.observe(b!, 2);
    set_visibility([[a!, 1]]);
    await vi.advanceTimersByTimeAsync(100);
    set_visibility([
        [a!, 0],
        [b!, 1],
    ]);
    await vi.advanceTimersByTimeAsync(200);
    expect(calls).toEqual([[2]]);
    tracker.dispose();
});

it("waits for the window to have focus", async () => {
    has_focus = false;
    const tracker = make_tracker();
    const [a] = rows(1);
    tracker.observe(a!, 1);
    set_visibility([[a!, 1]]);
    await vi.advanceTimersByTimeAsync(500);
    expect(calls).toEqual([]);

    has_focus = true;
    window.dispatchEvent(new Event("focus"));
    await vi.advanceTimersByTimeAsync(200);
    expect(calls).toEqual([[1]]);
    tracker.dispose();
});

it("does not send if focus is lost during the delay", async () => {
    const tracker = make_tracker();
    const [a] = rows(1);
    tracker.observe(a!, 1);
    set_visibility([[a!, 1]]);
    has_focus = false;
    await vi.advanceTimersByTimeAsync(200);
    expect(calls).toEqual([]);
    tracker.dispose();
});

it("retries a failed request when the messages are seen again", async () => {
    fail = true;
    const tracker = make_tracker();
    const [a] = rows(1);
    tracker.observe(a!, 1);
    set_visibility([[a!, 1]]);
    await vi.advanceTimersByTimeAsync(200);
    expect(unread.has(1)).toBe(true);

    fail = false;
    set_visibility([[a!, 0]]);
    set_visibility([[a!, 1]]);
    await vi.advanceTimersByTimeAsync(200);
    expect(calls).toEqual([[1], [1]]);
    expect(unread.has(1)).toBe(false);

    // Once read, the message is not sent again.
    set_visibility([[a!, 0]]);
    set_visibility([[a!, 1]]);
    await vi.advanceTimersByTimeAsync(200);
    expect(calls).toEqual([[1], [1]]);
    tracker.dispose();
});

it("does not send a message twice while its request is pending", async () => {
    const request = Promise.withResolvers<undefined>();
    const tracker = create_read_tracker({
        ...feed_options,
        is_unread: (id) => unread.has(id),
        async mark_as_read(ids) {
            calls.push(ids);
            await request.promise;
            for (const id of ids) {
                unread.delete(id);
            }
        },
    });
    const [a] = rows(1);
    tracker.observe(a!, 1);
    set_visibility([[a!, 1]]);
    await vi.advanceTimersByTimeAsync(200);
    window.dispatchEvent(new Event("focus"));
    await vi.advanceTimersByTimeAsync(200);
    expect(calls).toEqual([[1]]);
    request.resolve(undefined);
    await vi.advanceTimersByTimeAsync(0);
    window.dispatchEvent(new Event("focus"));
    await vi.advanceTimersByTimeAsync(200);
    expect(calls).toEqual([[1]]);
    tracker.dispose();
});

it("stops watching removed rows, and everything on dispose", async () => {
    const tracker = make_tracker();
    const [a, b] = rows(2);
    const stop = tracker.observe(a!, 1);
    tracker.observe(b!, 2);
    set_visibility([[a!, 1]]);
    stop();
    expect(observed_count()).toBe(1);
    await vi.advanceTimersByTimeAsync(200);
    expect(calls).toEqual([]);

    // A late entry for a removed row is ignored.
    report_late_entry(a!);
    await vi.advanceTimersByTimeAsync(200);
    expect(calls).toEqual([]);

    tracker.dispose();
    expect(observed_count()).toBe(0);
    window.dispatchEvent(new Event("focus"));
    await vi.advanceTimersByTimeAsync(200);
    expect(calls).toEqual([]);
});

it("marks every message of the feed once its newest message is on screen", async () => {
    const tracker = make_tracker();
    const [a, b] = rows(2);
    tracker.observe(a!, 3);
    tracker.observe(b!, 4);
    newest_loaded = [1, 2, 3, 4];
    // The newest message loaded, but more may follow: only what is on
    // screen.
    set_visibility([[a!, 1]]);
    await vi.advanceTimersByTimeAsync(200);
    expect(calls).toEqual([[3]]);
    set_visibility([[b!, 1]]);
    await vi.advanceTimersByTimeAsync(200);
    expect(calls).toEqual([[3], [1, 2, 4]]);
    tracker.dispose();
});

it("only marks what is on screen before the feed reaches the newest message", async () => {
    const tracker = make_tracker();
    const [a] = rows(1);
    tracker.observe(a!, 4);
    set_visibility([[a!, 1]]);
    await vi.advanceTimersByTimeAsync(200);
    expect(calls).toEqual([[4]]);
    tracker.dispose();
});

it("reports unread messages it may not mark, and marks them once it may", async () => {
    can_mark = false;
    const tracker = make_tracker();
    const [a, b] = rows(2);
    tracker.observe(a!, 1);
    tracker.observe(b!, 5);
    // A read message alone reports nothing.
    set_visibility([[b!, 1]]);
    await vi.advanceTimersByTimeAsync(200);
    expect(not_marked).toBe(0);
    set_visibility([[a!, 1]]);
    await vi.advanceTimersByTimeAsync(200);
    expect(calls).toEqual([]);
    expect(not_marked).toBe(1);

    can_mark = true;
    tracker.refresh();
    await vi.advanceTimersByTimeAsync(200);
    expect(calls).toEqual([[1]]);
    expect(not_marked).toBe(1);
    tracker.dispose();
});
