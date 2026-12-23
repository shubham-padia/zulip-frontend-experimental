// @vitest-environment jsdom

import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {is_app_outdated} from "../../src/state/app_update.ts";

const never = new AbortController().signal;

function page(script: string): string {
    return `<!doctype html><html><body><script type="module" src="${script}"></script></body></html>`;
}

function stub_page(reply: Response | Error): void {
    vi.stubGlobal(
        "fetch",
        vi.fn(async () =>
            reply instanceof Error ? Promise.reject(reply) : Promise.resolve(reply),
        ),
    );
}

beforeEach(() => {
    const script = document.createElement("script");
    script.type = "module";
    script.src = "/assets/index-one.js";
    document.head.append(script);
});

afterEach(() => {
    document.head.replaceChildren();
    vi.unstubAllGlobals();
});

describe("is_app_outdated", () => {
    it("compares the scripts of the server's page with this page's", async () => {
        stub_page(new Response(page("/assets/index-one.js")));
        await expect(is_app_outdated(never)).resolves.toBe(false);
        stub_page(new Response(page("/assets/index-two.js")));
        await expect(is_app_outdated(never)).resolves.toBe(true);
    });

    it("notices a build in which only the stylesheet changed", async () => {
        const stylesheet = (name: string): string =>
            `<link rel="stylesheet" crossorigin href="/assets/${name}">`;
        document.head.insertAdjacentHTML("beforeend", stylesheet("style-one.css"));
        const script = page("/assets/index-one.js");
        stub_page(new Response(script + stylesheet("style-one.css")));
        await expect(is_app_outdated(never)).resolves.toBe(false);
        stub_page(new Response(script + stylesheet("style-two.css")));
        await expect(is_app_outdated(never)).resolves.toBe(true);
    });

    it("keeps the running app when the server's page can't be loaded", async () => {
        stub_page(new TypeError("Failed to fetch"));
        await expect(is_app_outdated(never)).resolves.toBe(false);
        stub_page(new Response(page("/assets/index-two.js"), {status: 502}));
        await expect(is_app_outdated(never)).resolves.toBe(false);
        // A network's sign-in page has none of the app's scripts.
        stub_page(new Response("<p>Sign in to the Wi-Fi</p>"));
        await expect(is_app_outdated(never)).resolves.toBe(false);
    });
});
