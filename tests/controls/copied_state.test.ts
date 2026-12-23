// @vitest-environment jsdom

import {createRoot, flush} from "solid-js";
import {afterEach, beforeEach, expect, it, vi} from "vitest";

import type {CopiedState} from "../../src/controls/copied_state.ts";
import {create_copied_state} from "../../src/controls/copied_state.ts";

const write_text = vi.fn<(text: string) => Promise<void>>();

beforeEach(() => {
    vi.useFakeTimers();
    write_text.mockResolvedValue();
    vi.stubGlobal("navigator", {clipboard: {writeText: write_text}});
});

afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.resetAllMocks();
});

function create(): {state: CopiedState; dispose: () => void} {
    return createRoot((dispose) => ({state: create_copied_state(), dispose}));
}

it("says for a second that the text was copied", async () => {
    const {state, dispose} = create();
    expect(state.copied()).toBe(false);
    await state.copy("hello");
    flush();
    expect(write_text).toHaveBeenCalledExactlyOnceWith("hello");
    expect(state.copied()).toBe(true);

    // Copying again starts the second again.
    vi.advanceTimersByTime(900);
    await state.copy("hello");
    vi.advanceTimersByTime(900);
    flush();
    expect(state.copied()).toBe(true);
    vi.advanceTimersByTime(100);
    flush();
    expect(state.copied()).toBe(false);
    dispose();
});

it("says nothing once its button is gone", async () => {
    const {state, dispose} = create();
    const copying = state.copy("hello");
    dispose();
    await copying;
    flush();
    expect(state.copied()).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
});
