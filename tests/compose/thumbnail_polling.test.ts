// @vitest-environment jsdom

import {afterEach, beforeEach, expect, it, vi} from "vitest";

import {loading_thumbnail_paths, wait_for_thumbnail} from "../../src/compose/thumbnail_polling.ts";

beforeEach(() => {
    vi.useFakeTimers();
});

afterEach(() => {
    vi.useRealTimers();
});

it("finds the uploaded images without a thumbnail", () => {
    const image = (href: string, class_name: string): string =>
        `<a href="${href}"><img class="${class_name}"></a>`;
    expect(
        loading_thumbnail_paths(
            image("/user_uploads/2/ab/a.png", "image-loading-placeholder") +
                image("/user_uploads/2/ab/a.png", "inline-image image-loading-placeholder") +
                image("/user_uploads/2/ab/b.png", "inline-image") +
                image("https://example.com/c.png", "image-loading-placeholder"),
        ),
    ).toEqual(["2/ab/a.png"]);
    expect(loading_thumbnail_paths("<p>hi</p>")).toEqual([]);
});

it("asks again until a thumbnail is ready", async () => {
    let asked = 0;
    const waiting = wait_for_thumbnail(
        ["a", "b"],
        async (path_id) => {
            await Promise.resolve();
            asked += 1;
            if (path_id === "a") {
                throw new Error("offline");
            }
            return asked === 4;
        },
        new AbortController().signal,
    );
    await vi.runAllTimersAsync();
    expect(await waiting).toBe(true);
    expect(asked).toBe(4);
});

it("gives up after five attempts, or when told to stop", async () => {
    const has_thumbnail = vi.fn().mockResolvedValue(false);
    const waiting = wait_for_thumbnail(["a"], has_thumbnail, new AbortController().signal);
    await vi.runAllTimersAsync();
    expect(await waiting).toBe(false);
    expect(has_thumbnail).toHaveBeenCalledTimes(5);

    has_thumbnail.mockClear();
    const controller = new AbortController();
    const stopped = wait_for_thumbnail(["a"], has_thumbnail, controller.signal);
    await vi.advanceTimersByTimeAsync(0);
    controller.abort();
    expect(await stopped).toBe(false);
    expect(has_thumbnail).toHaveBeenCalledTimes(1);

    // Told to stop before the first answer.
    expect(await wait_for_thumbnail(["a"], has_thumbnail, AbortSignal.abort())).toBe(false);
});
