import {createSignal, flush} from "solid-js";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {ComposeBox} from "../../src/compose/compose_box.tsx";
import {compose_size_after, compose_size_button} from "../../src/compose/compose_size.ts";
import type {Narrow} from "../../src/narrow_url.ts";
import type {AppState} from "../../src/state/types.ts";
import {make_app_state} from "../fixtures/app_state.ts";
import {stub_popover_api} from "../fixtures/popover.ts";
import {render_with_app} from "../fixtures/render_with_app.tsx";

let cleanup: (() => void) | undefined;

beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn();
    stub_popover_api();
});

afterEach(() => {
    cleanup?.();
    cleanup = undefined;
    document.body.replaceChildren();
    localStorage.clear();
    window.location.hash = "";
});

function mount(
    narrow: Narrow,
    state: AppState = make_app_state(),
): {
    container: HTMLElement;
    calls: unknown[][];
    set_narrow: (narrow: Narrow) => void;
} {
    const [current_narrow, set_current_narrow] = createSignal<Narrow>(narrow);
    const app = render_with_app(() => <ComposeBox narrow={current_narrow()} />, {state});
    cleanup = app.dispose;
    app.container.querySelector<HTMLButtonElement>(".compose-reply-button")!.click();
    flush();
    return {
        container: app.container,
        calls: app.actions.calls,
        set_narrow(next) {
            set_current_narrow(next);
            flush();
        },
    };
}

function compose(container: HTMLElement): HTMLElement {
    return container.querySelector<HTMLElement>(".compose")!;
}

function size_button(container: HTMLElement): HTMLButtonElement {
    return container.querySelector<HTMLButtonElement>(".compose-size-button")!;
}

function size_classes(container: HTMLElement): string[] {
    return ["compose-intermediate", "compose-fullscreen"].filter((name) =>
        compose(container).classList.contains(name),
    );
}

function textarea(container: HTMLElement): HTMLTextAreaElement {
    return container.querySelector<HTMLTextAreaElement>(".compose-textarea")!;
}

function press(target: EventTarget, key: string, modifiers: KeyboardEventInit = {}): KeyboardEvent {
    const event = new KeyboardEvent("keydown", {
        key,
        bubbles: true,
        cancelable: true,
        ...modifiers,
    });
    target.dispatchEvent(event);
    flush();
    return event;
}

describe("compose_size_button", () => {
    it("offers to expand the box at its original size", () => {
        expect(compose_size_button("original", false)).toBe("expand");
    });

    it("offers the full size once the box is taller", () => {
        expect(compose_size_button("original", true)).toBe("maximize");
        expect(compose_size_button("intermediate", false)).toBe("maximize");
        expect(compose_size_button("intermediate", true)).toBe("maximize");
    });

    it("offers to collapse the full size box", () => {
        expect(compose_size_button("full", false)).toBe("collapse");
        expect(compose_size_button("full", true)).toBe("collapse");
    });

    it("maps each button to the size it gives", () => {
        expect(compose_size_after("expand")).toBe("intermediate");
        expect(compose_size_after("maximize")).toBe("full");
        expect(compose_size_after("collapse")).toBe("original");
    });
});

describe("size button", () => {
    const lunch: Narrow = {kind: "topic", channel_id: 9, topic: "lunch"};

    it("expands, maximizes and collapses the box", () => {
        const {container} = mount(lunch);
        expect(size_classes(container)).toEqual([]);
        expect(size_button(container).getAttribute("aria-label")).toBe("Expand compose box");
        expect(size_button(container).dataset["tooltip"]).toBe("Expand compose box");

        size_button(container).click();
        flush();
        expect(size_classes(container)).toEqual(["compose-intermediate"]);
        expect(size_button(container).getAttribute("aria-label")).toBe("Maximize compose box");
        expect(document.activeElement).toBe(textarea(container));

        size_button(container).click();
        flush();
        expect(size_classes(container)).toEqual(["compose-fullscreen"]);
        expect(size_button(container).getAttribute("aria-label")).toBe("Collapse compose box");
        expect(size_button(container).querySelector(".zulip-icon-collapse-diagonal")).not.toBe(
            null,
        );

        size_button(container).click();
        flush();
        expect(size_classes(container)).toEqual([]);
        expect(size_button(container).getAttribute("aria-label")).toBe("Expand compose box");
    });

    it("lets the taller box's height come from CSS", () => {
        const {container} = mount(lunch);
        expect(textarea(container).style.height).not.toBe("");
        size_button(container).click();
        flush();
        expect(textarea(container).style.height).toBe("");
    });

    it("goes back to the original size when the box closes", () => {
        const {container} = mount(lunch);
        size_button(container).click();
        flush();
        size_button(container).click();
        flush();
        expect(size_classes(container)).toEqual(["compose-fullscreen"]);
        container.querySelector<HTMLButtonElement>(".compose-close-button")!.click();
        flush();
        expect(size_classes(container)).toEqual([]);
        container.querySelector<HTMLButtonElement>(".compose-reply-button")!.click();
        flush();
        expect(size_classes(container)).toEqual([]);
        expect(size_button(container).getAttribute("aria-label")).toBe("Expand compose box");
    });

    it("goes back to the original size when a narrow closes the box", () => {
        const {container, set_narrow} = mount(lunch);
        size_button(container).click();
        flush();
        set_narrow({kind: "channel", channel_id: 10});
        expect(compose(container).classList.contains("compose-open")).toBe(false);
        expect(size_classes(container)).toEqual([]);
    });

    it("keeps its size when the box stays open for a narrow", () => {
        const {container, set_narrow} = mount(lunch);
        textarea(container).value = "Pizza?";
        textarea(container).dispatchEvent(new InputEvent("input", {bubbles: true}));
        size_button(container).click();
        flush();
        set_narrow({kind: "channel", channel_id: 10});
        expect(compose(container).classList.contains("compose-open")).toBe(true);
        expect(size_classes(container)).toEqual(["compose-intermediate"]);
    });

    it("goes back to the original size on sending", () => {
        const {container, calls} = mount(lunch);
        size_button(container).click();
        flush();
        size_button(container).click();
        flush();
        textarea(container).value = "Hello";
        textarea(container).dispatchEvent(new InputEvent("input", {bubbles: true}));
        flush();
        press(textarea(container), "Enter", {ctrlKey: true});
        expect(calls).toEqual([
            ["send_message", {kind: "channel", channel_id: 9, topic: "lunch"}, "Hello"],
        ]);
        expect(compose(container).classList.contains("compose-open")).toBe(true);
        expect(size_classes(container)).toEqual([]);
    });
});
