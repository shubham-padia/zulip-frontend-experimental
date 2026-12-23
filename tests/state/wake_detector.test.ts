// @vitest-environment jsdom

import {afterEach, beforeEach, expect, it, vi} from "vitest";

import {watch_for_wake} from "../../src/state/wake_detector.ts";

let controller: AbortController;
const on_wake = vi.fn();

beforeEach(() => {
    vi.useFakeTimers();
    controller = new AbortController();
    watch_for_wake(on_wake, controller.signal);
});
afterEach(() => {
    controller.abort();
    on_wake.mockClear();
    vi.useRealTimers();
});

it("tells when the clock jumped, once", () => {
    vi.advanceTimersByTime(60_000);
    vi.setSystemTime(Date.now() + 60_000);
    vi.advanceTimersByTime(5000);
    expect(on_wake).not.toHaveBeenCalled();
    vi.setSystemTime(Date.now() + 3 * 60 * 60 * 1000);
    vi.advanceTimersByTime(5000);
    expect(on_wake).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(60_000);
    expect(on_wake).toHaveBeenCalledTimes(1);
});

it("notices a sleep as soon as the page shows or resumes", () => {
    for (const [index, name] of ["visibilitychange", "resume"].entries()) {
        document.dispatchEvent(new Event(name));
        expect(on_wake).toHaveBeenCalledTimes(index);
        vi.setSystemTime(Date.now() + 100_000);
        document.dispatchEvent(new Event(name));
        expect(on_wake).toHaveBeenCalledTimes(index + 1);
    }
});

it("tells when the network is back, until aborted", () => {
    window.dispatchEvent(new Event("online"));
    expect(on_wake).toHaveBeenCalledTimes(1);
    controller.abort();
    window.dispatchEvent(new Event("online"));
    vi.setSystemTime(Date.now() + 100_000);
    vi.advanceTimersByTime(5000);
    expect(on_wake).toHaveBeenCalledTimes(1);
});
