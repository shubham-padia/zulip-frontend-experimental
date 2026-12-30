// @vitest-environment jsdom

import {expect, it, vi} from "vitest";

import {place_open_channel_paper} from "../../src/left_sidebar/open_channel_paper.ts";

function place(element: Element, top: number, height: number): void {
    const rect = new DOMRect(0, top, 200, height);
    vi.spyOn(element, "getBoundingClientRect").mockReturnValue(rect);
    vi.spyOn(element, "getClientRects").mockReturnValue(
        Object.assign(height === 0 ? [] : [rect], {item: () => rect}),
    );
}

it("goes on with the open channel's paper under a scrollbar that takes room", () => {
    const scroller = document.createElement("div");
    scroller.innerHTML = `
        <section class="left-sidebar-section">
            <div class="left-sidebar-section-header"></div>
            <ul><li class="channel-item-open"></li></ul>
        </section>
        <div class="left-sidebar-section-header" id="other"></div>`;
    const heading = scroller.querySelector(".left-sidebar-section-header")!;
    const channel = scroller.querySelector(".channel-item-open")!;
    let client_width = 200;
    vi.spyOn(scroller, "offsetWidth", "get").mockReturnValue(200);
    vi.spyOn(scroller, "clientWidth", "get").mockImplementation(() => client_width);
    const paper = (): string[] => {
        place_open_channel_paper(scroller);
        return ["top", "height"].map((name) =>
            scroller.style.getPropertyValue(`--paper-under-scrollbar-${name}`),
        );
    };
    place(scroller, 100, 500);
    place(heading, 150, 30);
    place(channel, 210, 60);
    const other = scroller.querySelector(":scope #other")!;
    place(other, 400, 30);

    // Over the list, it takes none.
    expect(paper()).toEqual(["", ""]);
    expect(heading.hasAttribute("data-over-paper")).toBe(false);
    client_width = 190;
    expect(paper()).toEqual(["104px", "72px"]);

    // Right below the heading, whose shade would fall on it.
    place(channel, 196, 60);
    paper();
    expect(heading.hasAttribute("data-over-paper")).toBe(true);
    expect(scroller.hasAttribute("data-paper-at-top")).toBe(false);

    // Scrolled partly, then entirely, under the heading.
    place(heading, 100, 30);
    place(channel, 116, 60);
    expect(paper()).toEqual(["30px", "52px"]);
    expect(heading.hasAttribute("data-over-paper")).toBe(true);
    expect(other.hasAttribute("data-over-paper")).toBe(false);
    expect(scroller.hasAttribute("data-paper-at-top")).toBe(true);
    place(channel, 0, 60);
    expect(paper()).toEqual(["30px", "0px"]);
    expect(heading.hasAttribute("data-over-paper")).toBe(false);

    // The paper reaches the end of the list, or lies below it.
    expect(scroller.hasAttribute("data-paper-at-end")).toBe(false);
    place(channel, 540, 60);
    paper();
    expect(scroller.hasAttribute("data-paper-at-end")).toBe(true);
    place(channel, 700, 60);
    paper();
    expect(scroller.hasAttribute("data-paper-at-end")).toBe(false);

    // Without a section, or a scroll far down, nothing covers it.
    place(channel, 196, 60);
    heading.remove();
    expect(paper()).toEqual(["90px", "72px"]);

    // Nothing of a hidden list is anywhere.
    place(channel, 540, 60);
    place(scroller, 0, 0);
    paper();
    expect(scroller.hasAttribute("data-paper-at-end")).toBe(false);
    place(scroller, 100, 500);

    // The marks go with the channel.
    place(other, 100, 30);
    place(channel, 110, 60);
    paper();
    expect(other.hasAttribute("data-over-paper")).toBe(true);
    channel.remove();
    expect(paper()[1]).toBe("");
    expect(scroller.hasAttribute("data-paper-at-top")).toBe(false);
    expect(other.hasAttribute("data-over-paper")).toBe(false);
});
