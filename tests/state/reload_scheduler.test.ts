import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {schedule_reload} from "../../src/state/reload_scheduler.ts";

const MINUTE_MS = 60 * 1000;

beforeEach(() => {
    vi.useFakeTimers();
});

afterEach(() => {
    vi.useRealTimers();
});

describe("schedule_reload", () => {
    it("reloads after a minute of idleness, plus the random variance", () => {
        const reload = vi.fn();
        schedule_reload({composing: false, reload, random: () => 0.5});
        vi.advanceTimersByTime(3.5 * MINUTE_MS - 1);
        expect(reload).not.toHaveBeenCalled();
        vi.advanceTimersByTime(1);
        expect(reload).toHaveBeenCalledTimes(1);
        // The unconditional timer is cleared.
        vi.advanceTimersByTime(60 * MINUTE_MS);
        expect(reload).toHaveBeenCalledTimes(1);
    });

    it("waits seven idle minutes while the user composes", () => {
        const reload = vi.fn();
        const scheduler = schedule_reload({composing: true, reload, random: () => 0});
        vi.advanceTimersByTime(7 * MINUTE_MS - 1);
        expect(reload).not.toHaveBeenCalled();
        vi.advanceTimersByTime(1);
        expect(reload).toHaveBeenCalledTimes(1);
        scheduler.stop();
    });

    it("starts the idle timer again on activity and compose changes", () => {
        const reload = vi.fn();
        const scheduler = schedule_reload({composing: false, reload, random: () => 0});
        vi.advanceTimersByTime(MINUTE_MS - 1);
        scheduler.note_activity();
        vi.advanceTimersByTime(MINUTE_MS - 1);
        expect(reload).not.toHaveBeenCalled();
        scheduler.note_composing(true);
        vi.advanceTimersByTime(7 * MINUTE_MS - 1);
        expect(reload).not.toHaveBeenCalled();
        scheduler.note_composing(false);
        vi.advanceTimersByTime(MINUTE_MS);
        expect(reload).toHaveBeenCalledTimes(1);
    });

    it("reloads after 30 minutes even while the user is active", () => {
        const reload = vi.fn();
        const scheduler = schedule_reload({composing: false, reload, random: () => 0});
        for (let minute = 0; minute < 29; minute += 1) {
            vi.advanceTimersByTime(MINUTE_MS - 1);
            scheduler.note_activity();
        }
        expect(reload).not.toHaveBeenCalled();
        vi.advanceTimersByTime(MINUTE_MS);
        expect(reload).toHaveBeenCalledTimes(1);
    });

    it("does nothing once stopped", () => {
        const reload = vi.fn();
        const scheduler = schedule_reload({composing: false, reload, random: () => 0});
        scheduler.stop();
        vi.advanceTimersByTime(60 * MINUTE_MS);
        expect(reload).not.toHaveBeenCalled();
    });
});
