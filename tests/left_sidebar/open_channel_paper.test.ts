// @vitest-environment jsdom

import {expect, it, vi} from "vitest";

import {place_paper_under_scrollbar} from "../../src/left_sidebar/open_channel_paper.ts";

function place(element: Element, top: number, height: number): void {
    vi.spyOn(element, "getBoundingClientRect").mockReturnValue(new DOMRect(0, top, 200, height));
}

it("goes on with the open channel's paper under a scrollbar that takes room", () => {
    const scroller = document.createElement("div");
    scroller.innerHTML = `
        <section class="left-sidebar-section">
            <div class="left-sidebar-section-header"></div>
            <ul><li class="channel-item-open"></li></ul>
        </section>`;
    const heading = scroller.querySelector(".left-sidebar-section-header")!;
    const channel = scroller.querySelector(".channel-item-open")!;
    let client_width = 200;
    vi.spyOn(scroller, "offsetWidth", "get").mockReturnValue(200);
    vi.spyOn(scroller, "clientWidth", "get").mockImplementation(() => client_width);
    const paper = (): string[] => {
        place_paper_under_scrollbar(scroller);
        return ["top", "height"].map((name) =>
            scroller.style.getPropertyValue(`--paper-under-scrollbar-${name}`),
        );
    };
    place(scroller, 100, 500);
    place(heading, 150, 30);
    place(channel, 196, 60);

    // Over the list, it takes none.
    expect(paper()).toEqual(["", ""]);
    client_width = 190;
    expect(paper()).toEqual(["90px", "72px"]);

    // Scrolled partly, then entirely, under the heading.
    place(heading, 100, 30);
    place(channel, 116, 60);
    expect(paper()).toEqual(["30px", "52px"]);
    place(channel, 0, 60);
    expect(paper()).toEqual(["30px", "0px"]);

    // Without a section, or a scroll far down, nothing covers it.
    place(channel, 196, 60);
    heading.remove();
    expect(paper()).toEqual(["90px", "72px"]);

    channel.remove();
    expect(paper()[1]).toBe("");
});
