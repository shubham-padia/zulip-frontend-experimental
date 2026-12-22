import {render} from "@solidjs/web";
import {flush} from "solid-js";
import {afterEach, expect, it, vi} from "vitest";

import {ToolbarScroller} from "../../src/compose/toolbar_scroller.tsx";

let dispose: (() => void) | undefined;

afterEach(() => {
    dispose?.();
    dispose = undefined;
    document.body.replaceChildren();
});

it("shows an arrow at each end with more buttons, and scrolls to them", () => {
    const container = document.createElement("div");
    document.body.append(container);
    dispose = render(
        () => (
            <ToolbarScroller>
                {(scroller) => <div ref={scroller.ref} onScroll={scroller.on_scroll} />}
            </ToolbarScroller>
        ),
        container,
    );
    flush();
    const bar = container.querySelector<HTMLElement>(":scope .compose-toolbar-scroller > div")!;
    const scroll_by = vi.fn();
    Object.defineProperties(bar, {
        scrollWidth: {value: 500},
        clientWidth: {value: 256},
        scrollBy: {value: scroll_by},
    });
    const arrow = (label: string): HTMLButtonElement =>
        container.querySelector<HTMLButtonElement>(`[aria-label="${CSS.escape(label)}"]`)!;
    const scrolled_to = (left: number): void => {
        Object.defineProperty(bar, "scrollLeft", {value: left, configurable: true});
        bar.dispatchEvent(new Event("scroll"));
        flush();
    };
    const shown = (): boolean[] => [
        !arrow("Scroll backward").hidden,
        !arrow("Scroll forward").hidden,
    ];
    scrolled_to(0);
    expect(shown()).toEqual([false, true]);
    arrow("Scroll forward").click();
    expect(scroll_by).toHaveBeenLastCalledWith({left: 160});
    scrolled_to(160);
    expect(shown()).toEqual([true, true]);
    scrolled_to(242);
    expect(shown()).toEqual([true, false]);
    arrow("Scroll backward").click();
    expect(scroll_by).toHaveBeenLastCalledWith({left: -160});

    // In a right-to-left page, scrollLeft counts down from 0.
    bar.style.direction = "rtl";
    scrolled_to(-160);
    expect(shown()).toEqual([true, true]);
    arrow("Scroll forward").click();
    expect(scroll_by).toHaveBeenLastCalledWith({left: -160});
});
