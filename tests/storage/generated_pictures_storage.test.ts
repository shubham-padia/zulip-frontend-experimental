// @vitest-environment jsdom
import {afterEach, beforeEach, expect, it, vi} from "vitest";

import {
    GENERATED_PICTURES_KEY,
    add_generated_pictures,
    load_generated_pictures,
} from "../../src/storage/generated_pictures_storage.ts";

beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers({now: new Date("2026-03-01T12:00:00Z")});
});

afterEach(() => {
    vi.useRealTimers();
});

it("keeps the pictures for a week", () => {
    expect(load_generated_pictures()).toEqual([]);
    add_generated_pictures(["/avatar/8", "/avatar/9"]);
    vi.setSystemTime(new Date("2026-03-08T11:59:00Z"));
    // Later ones do not keep the first ones for longer.
    add_generated_pictures(["/avatar/9", "/avatar/10"]);
    expect(load_generated_pictures()).toEqual(["/avatar/8", "/avatar/9", "/avatar/10"]);
    vi.setSystemTime(new Date("2026-03-08T12:00:00Z"));
    expect(load_generated_pictures()).toEqual([]);
});

it("keeps the last thousand pictures", () => {
    add_generated_pictures(Array.from({length: 1000}, (_, index) => `/avatar/${index}`));
    add_generated_pictures(["/avatar/1000"]);
    const urls = load_generated_pictures();
    expect(urls).toHaveLength(1000);
    expect(urls[0]).toBe("/avatar/1");
    expect(urls.at(-1)).toBe("/avatar/1000");
});

it("starts anew when what was saved is not valid", () => {
    localStorage.setItem(GENERATED_PICTURES_KEY, "{}");
    expect(load_generated_pictures()).toEqual([]);
});
