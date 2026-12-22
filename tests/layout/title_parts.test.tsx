import {flush} from "solid-js";
import {afterEach, beforeEach, expect, it, vi} from "vitest";

import {DescriptionLine, EXTEND_DELAY_MS} from "../../src/layout/title_parts.tsx";
import {render_with_app} from "../fixtures/render_with_app.tsx";

beforeEach(() => {
    vi.useFakeTimers();
});

afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
});

function set_widths(scroll_width: number, client_width: number): void {
    vi.spyOn(Element.prototype, "scrollWidth", "get").mockReturnValue(scroll_width);
    vi.spyOn(Element.prototype, "clientWidth", "get").mockReturnValue(client_width);
}

function wait(): void {
    vi.advanceTimersByTime(EXTEND_DELAY_MS);
    flush();
}

function render_description(): {
    line: Element;
    is_extended: () => boolean;
    dispose: () => void;
} {
    const app = render_with_app(() => (
        <DescriptionLine>
            See <a href="#recent">this</a>
        </DescriptionLine>
    ));
    const line = app.container.querySelector(".narrow-title-description-line")!;
    const text = line.querySelector(".narrow-title-description")!;
    expect(text.textContent).toBe("See this");
    return {
        line,
        is_extended: () => text.classList.contains("narrow-title-description-extended"),
        dispose: app.dispose,
    };
}

it("opens a description that is cut off, under a resting pointer", () => {
    set_widths(500, 200);
    const {line, is_extended, dispose} = render_description();
    line.dispatchEvent(new Event("pointerenter"));
    expect(is_extended()).toBe(false);
    wait();
    expect(is_extended()).toBe(true);
    line.dispatchEvent(new Event("pointerleave"));
    flush();
    expect(is_extended()).toBe(false);

    // A pointer that only passes over it opens nothing.
    line.dispatchEvent(new Event("pointerenter"));
    line.dispatchEvent(new Event("pointerleave"));
    wait();
    expect(is_extended()).toBe(false);
    dispose();
});

it("opens for the focus on its link", () => {
    set_widths(500, 200);
    const {line, is_extended, dispose} = render_description();
    const link = line.querySelector("a")!;
    link.focus();
    wait();
    expect(is_extended()).toBe(true);
    link.blur();
    flush();
    expect(is_extended()).toBe(false);
    dispose();
});

it("leaves a description that fits as it is", () => {
    set_widths(200, 200);
    const {line, is_extended, dispose} = render_description();
    line.dispatchEvent(new Event("pointerenter"));
    wait();
    expect(is_extended()).toBe(false);
    dispose();
});
