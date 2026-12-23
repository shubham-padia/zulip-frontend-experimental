// @vitest-environment jsdom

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
let end_visible = true;
let noted: number[][];

beforeEach(() => {
    vi.useFakeTimers();
    install_fake_intersection_observer();
    has_focus = true;
    fail = false;
    can_mark = true;
    not_marked = 0;
    newest_loaded = [1, 2, 3, 4];
    end_visible = true;
    noted = [];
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
    note_visible(visible: ReadonlySet<number>) {
        noted.push([...visible]);
    },
    is_end_visible: () => end_visible,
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

// Watches one row for each message, oldest first.
function watch(tracker: ReturnType<typeof create_read_tracker>, ids: number[]): HTMLElement[] {
    return ids.map((id) => {
        const row = document.createElement("div");
        tracker.observe(row, id);
        return row;
    });
}

it("marks every message of the feed once its newest message is on screen", async () => {
    const tracker = make_tracker();
    const [third, fourth] = watch(tracker, [3, 4]);
    set_visibility([[third!, 1]]);
    await vi.advanceTimersByTimeAsync(100);
    expect(noted).toEqual([[3]]);
    expect(calls).toEqual([]);
    set_visibility([[fourth!, 1]]);
    expect(calls).toEqual([]);
    await vi.advanceTimersByTimeAsync(100);
    expect(calls).toEqual([[1, 2, 3, 4]]);

    // Once read, the messages are not sent again.
    tracker.refresh();
    await vi.advanceTimersByTimeAsync(100);
    expect(calls).toHaveLength(1);

    // Marked as unread in another window, they stay so until the user
    // does something here.
    unread.add(2);
    tracker.check();
    await vi.advanceTimersByTimeAsync(100);
    expect(calls).toHaveLength(1);
    tracker.refresh();
    await vi.advanceTimersByTimeAsync(100);
    expect(calls).toEqual([[1, 2, 3, 4], [2]]);
    tracker.dispose();
});

it("marks nothing before the feed has the narrow's newest message", async () => {
    newest_loaded = undefined;
    const tracker = make_tracker();
    const [row] = watch(tracker, [4]);
    set_visibility([[row!, 1]]);
    await vi.advanceTimersByTimeAsync(100);
    expect(calls).toEqual([]);
    tracker.dispose();
});

it("waits for the end of a tall newest message", async () => {
    end_visible = false;
    const tracker = make_tracker();
    const [row] = watch(tracker, [4]);
    set_visibility([[row!, 0.1, 2000]]);
    await vi.advanceTimersByTimeAsync(100);
    expect(calls).toEqual([]);
    end_visible = true;
    tracker.refresh();
    await vi.advanceTimersByTimeAsync(100);
    expect(calls).toHaveLength(1);
    tracker.dispose();
});

it("waits until scrolling stops", async () => {
    const tracker = make_tracker();
    const [row] = watch(tracker, [4]);
    set_visibility([[row!, 1]]);
    await vi.advanceTimersByTimeAsync(60);
    set_visibility([[row!, 0]]);
    await vi.advanceTimersByTimeAsync(200);
    expect(calls).toEqual([]);
    tracker.dispose();
});

it("waits for the window to have focus", async () => {
    has_focus = false;
    const tracker = make_tracker();
    const [row] = watch(tracker, [4]);
    set_visibility([[row!, 1]]);
    await vi.advanceTimersByTimeAsync(500);
    expect(calls).toEqual([]);

    has_focus = true;
    window.dispatchEvent(new Event("focus"));
    has_focus = false;
    await vi.advanceTimersByTimeAsync(100);
    expect(calls).toEqual([]);

    has_focus = true;
    window.dispatchEvent(new Event("focus"));
    await vi.advanceTimersByTimeAsync(100);
    expect(calls).toHaveLength(1);
    tracker.dispose();
});

it("marks nothing under a dialog or an overlay", async () => {
    const tracker = make_tracker();
    const [row] = watch(tracker, [4]);
    const overlay = document.createElement("div");
    overlay.setAttribute("aria-modal", "true");
    document.body.append(overlay);
    set_visibility([[row!, 1]]);
    await vi.advanceTimersByTimeAsync(100);
    expect(calls).toEqual([]);
    overlay.remove();
    tracker.refresh();
    await vi.advanceTimersByTimeAsync(100);
    expect(calls).toHaveLength(1);
    tracker.dispose();
});

it("retries a failed request when the messages are seen again", async () => {
    fail = true;
    const tracker = make_tracker();
    const [row] = watch(tracker, [4]);
    set_visibility([[row!, 1]]);
    await vi.advanceTimersByTimeAsync(100);
    expect(unread.has(1)).toBe(true);

    fail = false;
    tracker.refresh();
    await vi.advanceTimersByTimeAsync(100);
    expect(calls).toHaveLength(2);
    expect(unread.has(1)).toBe(false);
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
        },
    });
    const [row] = watch(tracker, [4]);
    set_visibility([[row!, 1]]);
    await vi.advanceTimersByTimeAsync(100);
    tracker.refresh();
    await vi.advanceTimersByTimeAsync(100);
    expect(calls).toHaveLength(1);
    request.resolve(undefined);
    tracker.dispose();
});

it("stops watching removed rows, and everything on dispose", async () => {
    const tracker = make_tracker();
    const [a, b] = rows(2);
    const stop = tracker.observe(a!, 4);
    tracker.observe(b!, 3);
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

it("reports unread messages it may not mark, and marks them once it may", async () => {
    can_mark = false;
    newest_loaded = [4, 5];
    unread = new Set([4]);
    const tracker = make_tracker();
    const [row] = watch(tracker, [5]);
    set_visibility([[row!, 1]]);
    await vi.advanceTimersByTimeAsync(100);
    expect(calls).toEqual([]);
    expect(not_marked).toBe(1);

    can_mark = true;
    tracker.refresh();
    await vi.advanceTimersByTimeAsync(100);
    expect(calls).toEqual([[4]]);

    // Read messages alone report nothing.
    can_mark = false;
    tracker.refresh();
    await vi.advanceTimersByTimeAsync(100);
    expect(not_marked).toBe(1);
    tracker.dispose();
});
