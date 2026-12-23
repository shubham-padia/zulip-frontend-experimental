// @vitest-environment jsdom

import {afterEach, beforeEach, expect, it, vi} from "vitest";

import {when_idle} from "../src/when_idle.ts";

beforeEach(() => {
    vi.useFakeTimers();
});

afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
});

it("waits for the browser to be idle", () => {
    const request = vi.fn((_work: () => void) => 7);
    const cancel = vi.fn();
    vi.stubGlobal("requestIdleCallback", request);
    vi.stubGlobal("cancelIdleCallback", cancel);
    const work = vi.fn();
    const stop = when_idle(work);
    expect(work).not.toHaveBeenCalled();
    request.mock.calls[0]![0]();
    expect(work).toHaveBeenCalledOnce();
    stop();
    expect(cancel).toHaveBeenCalledWith(7);
});

it("waits a moment where the browser does not tell", () => {
    Reflect.deleteProperty(window, "requestIdleCallback");
    const work = vi.fn();
    when_idle(work)();
    vi.runAllTimers();
    expect(work).not.toHaveBeenCalled();
    when_idle(work);
    vi.runAllTimers();
    expect(work).toHaveBeenCalledOnce();
});
