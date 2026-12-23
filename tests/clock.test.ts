import {createRoot, flush} from "solid-js";
import {afterEach, beforeEach, expect, test, vi} from "vitest";

import {create_clock, create_today} from "../src/clock.ts";

beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T12:00:00Z"));
});

afterEach(() => {
    vi.useRealTimers();
});

test("follows the clock until its component goes away", () => {
    const {clock, dispose} = createRoot((dispose_root) => ({
        clock: create_clock(30_000),
        dispose: dispose_root,
    }));
    flush();
    const seconds = (): number => clock.now().getUTCSeconds();
    expect(seconds()).toBe(0);
    vi.advanceTimersByTime(29_000);
    flush();
    expect(seconds()).toBe(0);

    clock.update();
    flush();
    expect(seconds()).toBe(29);

    vi.advanceTimersByTime(1000);
    flush();
    expect(seconds()).toBe(30);

    dispose();
    expect(vi.getTimerCount()).toBe(0);
});

test("follows the day, also after the computer slept", () => {
    vi.setSystemTime(new Date(2026, 0, 1, 22, 0));
    const {today, dispose} = createRoot((dispose_root) => ({
        today: create_today(),
        dispose: dispose_root,
    }));
    flush();
    const first = today();
    vi.advanceTimersByTime(60_000);
    flush();
    expect(today()).toBe(first);

    // Timers stand still while the computer sleeps, the clock does not.
    vi.setSystemTime(new Date(2026, 0, 2, 8, 0));
    vi.advanceTimersByTime(60_000);
    flush();
    expect(today().getDate()).toBe(2);
    dispose();
});
