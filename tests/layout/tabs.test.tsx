import {createSignal, flush} from "solid-js";
import {afterEach, expect, it, vi} from "vitest";

import {Tabs} from "../../src/layout/tabs.tsx";
import {render_with_app} from "../fixtures/render_with_app.tsx";

let dispose: (() => void) | undefined;

afterEach(() => {
    dispose?.();
    dispose = undefined;
    document.documentElement.dir = "";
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
        <Tabs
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

it("moves between the tabs with the arrow keys, past disabled ones", () => {
    const [value, set_value] = createSignal<"one" | "two" | "three" | "four">("one");
    const app = render_with_app(() => (
        <Tabs
            label="Parts"
            value={value()}
            tabs={[
                {key: "one", label: "One"},
                {key: "two", label: "Two", disabled: true},
                {key: "three", label: "Three"},
                {key: "four", label: "Four"},
            ]}
            on_change={set_value}
        />
    ));
    dispose = app.dispose;
    const press = (key: string): boolean => {
        const event = new KeyboardEvent("keydown", {key, bubbles: true, cancelable: true});
        app.container.querySelector("[aria-selected='true']")!.dispatchEvent(event);
        flush();
        return event.defaultPrevented;
    };
    expect(press("ArrowRight")).toBe(true);
    expect(value()).toBe("three");
    expect(document.activeElement?.textContent).toBe("Three");
    press("ArrowLeft");
    expect(value()).toBe("one");
    // As in Zulip, the keys stop at either end.
    press("ArrowLeft");
    expect(value()).toBe("one");
    press("ArrowRight");
    press("ArrowRight");
    press("ArrowRight");
    expect(value()).toBe("four");
    // The page keeps the other keys.
    expect(press("ArrowDown")).toBe(false);
    expect(value()).toBe("four");

    // The next tab is to the left on a right-to-left page.
    document.documentElement.dir = "rtl";
    press("ArrowRight");
    expect(value()).toBe("three");
    expect(document.activeElement?.textContent).toBe("Three");
});

it("keeps the focus on the selected tab when something else switches them", () => {
    const [value, set_value] = createSignal<"one" | "two">("one");
    const app = render_with_app(() => (
        <Tabs
            label="Parts"
            value={value()}
            tabs={[
                {key: "one", label: "One"},
                {key: "two", label: "Two"},
            ]}
            on_change={set_value}
        />
    ));
    dispose = app.dispose;
    set_value("two");
    flush();
    // The focus is elsewhere, and stays there.
    expect(document.activeElement).toBe(document.body);

    app.container.querySelector<HTMLButtonElement>("[aria-selected='true']")!.focus();
    set_value("one");
    flush();
    expect(document.activeElement?.textContent).toBe("One");
});
