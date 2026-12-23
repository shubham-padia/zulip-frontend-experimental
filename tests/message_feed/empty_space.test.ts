// @vitest-environment jsdom

import {afterEach, beforeEach, expect, it, vi} from "vitest";

import {EMPTY_SPACE_PROPERTY, track_empty_space} from "../../src/message_feed/empty_space.ts";
import {install_fake_layout, report_resize} from "../fixtures/fake_layout.ts";

beforeEach(install_fake_layout);

afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
});

it("keeps the empty space of a feed up to date", async () => {
    const scroller = document.createElement("div");
    const content = document.createElement("div");
    scroller.append(content);
    let height = 600;
    let content_height = 150;
    vi.spyOn(scroller, "getBoundingClientRect").mockImplementation(
        () => new DOMRect(0, 0, 400, height),
    );
    vi.spyOn(content, "getBoundingClientRect").mockImplementation(
        () => new DOMRect(0, 0, 400, content_height),
    );
    const space = (): string => scroller.style.getPropertyValue(EMPTY_SPACE_PROPERTY);
    const stop = track_empty_space(scroller);
    expect(space()).toBe("450px");

    height = 500;
    report_resize(scroller, height);
    expect(space()).toBe("350px");

    // The list writes the content's height in its style.
    content_height = 700;
    content.style.height = "700px";
    await vi.waitFor(() => {
        expect(space()).toBe("0px");
    });

    stop();
    content_height = 100;
    report_resize(scroller, height);
    expect(space()).toBe("0px");
});

it("does nothing for a scroller without content", () => {
    const scroller = document.createElement("div");
    track_empty_space(scroller)();
    expect(scroller.style.getPropertyValue(EMPTY_SPACE_PROPERTY)).toBe("");
});
