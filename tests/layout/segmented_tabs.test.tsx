import {createSignal, flush} from "solid-js";
import {afterEach, expect, it, vi} from "vitest";

import {SegmentedTabs} from "../../src/layout/segmented_tabs.tsx";
import {render_with_app} from "../fixtures/render_with_app.tsx";

let dispose: (() => void) | undefined;

afterEach(() => {
    dispose?.();
    dispose = undefined;
    vi.restoreAllMocks();
});

async function next_frame(): Promise<void> {
    await new Promise((resolve) => {
        requestAnimationFrame(resolve);
    });
}

it("scrolls to the selected tab only where the tabs don't all fit", async () => {
    const scrolled_to: (string | null)[] = [];
    Element.prototype.scrollIntoView = function (this: Element) {
        scrolled_to.push(this.textContent);
    };
    const width = vi.spyOn(Element.prototype, "scrollWidth", "get").mockReturnValue(0);
    const [value, set_value] = createSignal<"one" | "two">("one");
    dispose = render_with_app(() => (
        <SegmentedTabs
            label="Parts"
            value={value()}
            tabs={[
                {key: "one", label: "One"},
                {key: "two", label: "Two"},
            ]}
            on_change={set_value}
        />
    )).dispose;
    await next_frame();
    expect(scrolled_to).toEqual([]);

    width.mockReturnValue(500);
    set_value("two");
    flush();
    await next_frame();
    expect(scrolled_to).toEqual(["Two"]);
});
