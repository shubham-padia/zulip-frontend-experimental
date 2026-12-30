import {afterEach, expect, it, vi} from "vitest";

import {with_lock} from "../src/web_lock.ts";

afterEach(() => {
    vi.unstubAllGlobals();
});

it("uses the browser's locks, which all tabs share", async () => {
    const request = vi.fn(async (_name: string, task: () => Promise<void>) => task());
    vi.stubGlobal("navigator", {locks: {request}});
    const task = vi.fn(async () => {
        await Promise.resolve();
    });
    await with_lock("a", task);
    expect(request).toHaveBeenCalledWith("a", task);
    expect(task).toHaveBeenCalledTimes(1);
});

it("runs a tab's tasks in turn where the browser has no locks", async () => {
    vi.stubGlobal("navigator", {});
    const first = Promise.withResolvers<undefined>();
    const done: string[] = [];
    const tasks = [
        with_lock("a", async () => {
            await first.promise;
            done.push("first");
            throw new Error("failed");
        }),
        with_lock("a", async () => {
            await Promise.resolve();
            done.push("second");
        }),
        with_lock("b", async () => {
            await Promise.resolve();
            done.push("other");
        }),
    ];
    await tasks[2];
    first.resolve(undefined);
    await expect(tasks[0]).rejects.toThrow("failed");
    await tasks[1];
    expect(done).toEqual(["other", "first", "second"]);
});
