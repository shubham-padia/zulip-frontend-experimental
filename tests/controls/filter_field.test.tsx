import {render} from "@solidjs/web";
import {createSignal, flush} from "solid-js";
import {expect, it} from "vitest";

import {FilterField} from "../../src/controls/filter_field.tsx";

it("clears its text with a button, and keeps the focus", () => {
    const [text, set_text] = createSignal("design");
    const dispose = render(
        () => (
            <FilterField
                value={text()}
                label="Filter channels"
                placeholder="Filter"
                on_input={set_text}
            />
        ),
        document.body,
    );
    flush();
    const clear = (): HTMLButtonElement | null =>
        document.querySelector("[aria-label='Clear filter']");
    clear()!.click();
    flush();
    expect(text()).toBe("");
    expect(clear()).toBeNull();
    expect(document.activeElement).toBe(document.querySelector("input"));
    dispose();
});
