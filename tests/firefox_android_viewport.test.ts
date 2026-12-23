// @vitest-environment jsdom

import {afterEach, expect, it} from "vitest";

import {resize_for_firefox_android_keyboard} from "../src/firefox_android_viewport.ts";

const base = "width=device-width, initial-scale=1";

function viewport_for(user_agent: string): string {
    document.head.innerHTML = `<meta name="viewport" content="${base}">`;
    resize_for_firefox_android_keyboard(user_agent);
    return document.querySelector<HTMLMetaElement>("meta[name=viewport]")!.content;
}

afterEach(() => {
    document.head.replaceChildren();
});

it("lets the keyboard of Firefox on Android resize the page", () => {
    expect(
        viewport_for("Mozilla/5.0 (Android 15; Mobile; rv:140.0) Gecko/140.0 Firefox/140.0"),
    ).toBe(`${base}, interactive-widget=resizes-content`);
});

it("leaves other browsers as they are", () => {
    for (const user_agent of [
        "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36",
        "Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0",
    ]) {
        expect(viewport_for(user_agent)).toBe(base);
    }
});

it("does nothing without a viewport", () => {
    document.head.replaceChildren();
    expect(() => {
        resize_for_firefox_android_keyboard("Android Firefox/140.0");
    }).not.toThrow();
});
