import {flush} from "solid-js";
import {afterEach, expect, it, vi} from "vitest";

import {hotkey_feedback} from "../../src/hotkeys/hotkey_feedback.ts";
import {make_app_state} from "../fixtures/app_state.ts";

afterEach(() => {
    vi.useRealTimers();
});

it("shows one notice per app for a few seconds", () => {
    vi.useFakeTimers();
    const state = make_app_state();
    const feedback = hotkey_feedback(state);
    expect(hotkey_feedback(state)).toBe(feedback);
    expect(hotkey_feedback(make_app_state())).not.toBe(feedback);
    feedback.show({title: "A", text: "first"});
    vi.advanceTimersByTime(3000);
    feedback.show({title: "B", text: "second"});
    vi.advanceTimersByTime(3000);
    flush();
    expect(feedback.current()).toEqual({title: "B", text: "second"});
    vi.advanceTimersByTime(1000);
    flush();
    expect(feedback.current()).toBeUndefined();
    feedback.show({title: "C", text: "third"});
    feedback.hide();
    flush();
    expect(feedback.current()).toBeUndefined();
});

it("keeps the notice of a running action until it is done", () => {
    vi.useFakeTimers();
    const feedback = hotkey_feedback(make_app_state());
    feedback.show({text: "Working…", in_progress: true});
    vi.advanceTimersByTime(60_000);
    flush();
    expect(feedback.current()?.text).toBe("Working…");
    feedback.show({text: "Done!"});
    vi.advanceTimersByTime(4000);
    flush();
    expect(feedback.current()).toBeUndefined();
});

it("keeps a notice while the pointer is on it", () => {
    vi.useFakeTimers();
    const feedback = hotkey_feedback(make_app_state());
    feedback.show({text: "Message moved"});
    vi.advanceTimersByTime(3500);
    feedback.hold();
    vi.advanceTimersByTime(60_000);
    flush();
    expect(feedback.current()?.text).toBe("Message moved");
    feedback.release();
    vi.advanceTimersByTime(1900);
    flush();
    expect(feedback.current()?.text).toBe("Message moved");
    vi.advanceTimersByTime(100);
    flush();
    expect(feedback.current()).toBeUndefined();
});
