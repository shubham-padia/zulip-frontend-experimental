import {expect, it} from "vitest";

import {render_draft_preview} from "../../src/drafts/draft_preview.ts";

it("renders each content once, a few at a time", async () => {
    const started: string[] = [];
    const finish: (() => void)[] = [];
    const render = async (content: string): Promise<string> => {
        started.push(content);
        await new Promise<void>((resolve) => {
            finish.push(resolve);
        });
        return `<p>${content}</p>`;
    };
    const contents = ["a", "b", "c", "d", "e"];
    const results = Promise.all(
        contents.map(async (content) => render_draft_preview(render, content)),
    );
    const again = render_draft_preview(render, "a");
    await Promise.resolve();
    expect(started).toEqual(["a", "b", "c", "d"]);
    finish.shift()?.();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(started).toEqual(["a", "b", "c", "d", "e"]);
    for (const resolve of finish.splice(0)) {
        resolve();
    }
    await new Promise((resolve) => setTimeout(resolve, 0));
    for (const resolve of finish.splice(0)) {
        resolve();
    }
    expect(await results).toEqual(contents.map((content) => `<p>${content}</p>`));
    expect(await again).toBe("<p>a</p>");
    expect(started).toHaveLength(5);
});

it("tries again after a failed render", async () => {
    let fail = true;
    const render = async (content: string): Promise<string> => {
        await Promise.resolve();
        if (fail) {
            throw new Error("rate limited");
        }
        return content;
    };
    await expect(render_draft_preview(render, "x")).rejects.toThrow("rate limited");
    fail = false;
    expect(await render_draft_preview(render, "x")).toBe("x");
});
