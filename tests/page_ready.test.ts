// @vitest-environment jsdom

import {afterEach, expect, it, vi} from "vitest";

import {page_ready} from "../src/page_ready.ts";

afterEach(() => {
    vi.restoreAllMocks();
    document.head.replaceChildren();
});

function watch_page_ready(): {is_ready: () => boolean} {
    let ready = false;
    void (async () => {
        await page_ready();
        ready = true;
    })();
    return {is_ready: () => ready};
}

async function settle(): Promise<void> {
    await new Promise((resolve) => {
        setTimeout(resolve, 0);
    });
}

it("is ready at once on a page that has loaded", async () => {
    const page = watch_page_ready();
    await settle();
    expect(page.is_ready()).toBe(true);
});

it("waits for the page's elements", async () => {
    const ready_state = vi.spyOn(document, "readyState", "get").mockReturnValue("loading");
    const page = watch_page_ready();
    await settle();
    expect(page.is_ready()).toBe(false);
    ready_state.mockReturnValue("interactive");
    document.dispatchEvent(new Event("DOMContentLoaded"));
    await settle();
    expect(page.is_ready()).toBe(true);
});

it.each(["load", "error"])("waits for a stylesheet's %s event", async (type) => {
    const link = document.createElement("link");
    link.rel = "stylesheet";
    document.head.append(link);
    const page = watch_page_ready();
    await settle();
    expect(page.is_ready()).toBe(false);
    link.dispatchEvent(new Event(type));
    await settle();
    expect(page.is_ready()).toBe(true);
});
