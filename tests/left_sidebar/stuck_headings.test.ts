// @vitest-environment jsdom

import {createRoot, flush} from "solid-js";
import {afterEach, expect, it, vi} from "vitest";

import {use_stuck_headings} from "../../src/left_sidebar/stuck_headings.ts";

afterEach(() => {
    vi.restoreAllMocks();
});

function place(element: Element, top: number, height: number): void {
    vi.spyOn(element, "getBoundingClientRect").mockReturnValue(new DOMRect(0, top, 200, height));
}

it("marks the headings that stay at the top of the scrolled sidebar", () => {
    const scroller = document.createElement("div");
    scroller.innerHTML = `
        <div class="left-sidebar-section-header"></div><div></div>
        <div class="left-sidebar-section-header"></div><div></div>`;
    const [first, first_rows, second, second_rows] = scroller.children;
    place(scroller, 100, 500);
    const dispose = createRoot((dispose_root) => {
        use_stuck_headings(() => scroller);
        use_stuck_headings(() => undefined);
        return dispose_root;
    });
    flush();
    const scroll_to = (top: number): void => {
        scroller.scrollTop = top;
        scroller.dispatchEvent(new Event("scroll"));
    };
    const marks = (): string[] =>
        [scroller, first!, second!].map((element) =>
            element
                .getAttributeNames()
                .filter((name) => name.startsWith("data-"))
                .join(" "),
        );

    place(first!, 99, 30);
    place(first_rows!, 129, 200);
    place(second!, 329, 30);
    place(second_rows!, 359, 200);
    scroll_to(1);
    expect(marks()).toEqual(["data-scrolled", "data-stuck", ""]);

    // The rows of the first section are above the heading's end.
    place(first_rows!, -80, 200);
    place(second!, 120, 30);
    scroll_to(210);
    expect(marks()).toEqual(["data-scrolled", "data-stuck data-past-rows", ""]);

    // The second heading pushes the first one out, which still lies over
    // rows until it is gone.
    place(first_rows!, -100, 200);
    place(first!, 80, 30);
    place(second!, 110, 30);
    scroll_to(220);
    expect(marks()).toEqual(["data-scrolled", "data-stuck data-past-rows", ""]);

    place(first!, 70, 30);
    place(second!, 100, 30);
    place(second_rows!, 130, 200);
    scroll_to(230);
    expect(marks()).toEqual(["data-scrolled", "", "data-stuck"]);

    place(first!, 100, 30);
    scroll_to(0);
    expect(marks()).toEqual(["", "", ""]);

    dispose();
    scroll_to(1);
    expect(marks()).toEqual(["", "", ""]);
});
