// @vitest-environment jsdom

import {readFileSync} from "node:fs";
import path from "node:path";

import {afterEach, expect, it, vi} from "vitest";

import {keep_view_on_reload, show_loading_error} from "../src/first_loading_screen.ts";
import {reload_page} from "../src/leave_page.ts";

vi.mock("../src/leave_page.ts", () => ({leave_for_page: vi.fn(), reload_page: vi.fn()}));

afterEach(() => {
    vi.unstubAllGlobals();
    document.body.replaceChildren();
});

function show_page(): void {
    const html = readFileSync(path.join(import.meta.dirname, "../index.html"), "utf8");
    document.body.innerHTML = new DOMParser().parseFromString(html, "text/html").body.innerHTML;
}

it("reloads the page in place from its links", () => {
    show_page();
    keep_view_on_reload();
    const links = document.querySelectorAll<HTMLElement>(".app-status a");
    expect(links).toHaveLength(2);
    for (const link of links) {
        link.click();
    }
    expect(reload_page).toHaveBeenCalledTimes(2);
});

it("shows that the app did not load, unless it had started", () => {
    show_page();
    show_loading_error();
    expect(document.querySelector(".app-loading-failed .app-loading-error")).not.toBeNull();
    document.querySelector("#app")!.replaceChildren();
    expect(show_loading_error).not.toThrow();
    expect(document.querySelector(".app-loading-failed")).toBeNull();
});
