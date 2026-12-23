// @vitest-environment jsdom
import {afterEach, beforeEach, expect, it, vi} from "vitest";

import {load_generated_pictures} from "../../src/storage/generated_pictures_storage.ts";
import type * as generated_pictures from "../../src/user_picture/generated_pictures.ts";

beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers();
});

afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.resetModules();
});

// A visit loads the module anew.
async function visit(): Promise<typeof generated_pictures> {
    vi.resetModules();
    return import("../../src/user_picture/generated_pictures.ts");
}

it("remembers generated pictures, but no others, for the next visit", async () => {
    const contents: Record<string, string> = {
        "/user_avatars/2/generated1.png": "Software\0Jdenticon",
        "/user_avatars/2/generated2.png": "Software\0Jdenticon",
        "/user_avatars/2/photo.png": "",
    };
    vi.stubGlobal(
        "fetch",
        vi.fn().mockImplementation((url: string) => new Response(contents[url])),
    );
    const first = await visit();
    await first.find_picture_kind("/user_avatars/2/generated1.png");
    await first.find_picture_kind("/user_avatars/2/generated2.png");
    expect(await first.find_picture_kind("/user_avatars/2/photo.png")).toBe("uploaded");
    vi.runAllTimers();
    expect(load_generated_pictures()).toEqual([
        "/user_avatars/2/generated1.png",
        "/user_avatars/2/generated2.png",
    ]);

    const second = await visit();
    expect(second.known_picture_kind("/user_avatars/2/generated1.png")).toBe("generated");
    expect(second.known_picture_kind("/user_avatars/2/photo.png")).toBeUndefined();
});
