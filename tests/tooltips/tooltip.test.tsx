import type {JSX} from "@solidjs/web";
import {render} from "@solidjs/web";
import {createSignal, flush} from "solid-js";
import {afterEach, describe, expect, it, vi} from "vitest";

import {install_pointer_moved} from "../../src/pointer_moved.ts";
import type {TooltipController} from "../../src/tooltips/tooltip.tsx";
import {create_tooltip} from "../../src/tooltips/tooltip.tsx";
import {compute_tooltip_position} from "../../src/tooltips/tooltip_position.ts";
import {mark_keyboard_used} from "../fixtures/keyboard.ts";

let dispose: (() => void) | undefined;

afterEach(() => {
    dispose?.();
    dispose = undefined;
    document.body.replaceChildren();
    vi.useRealTimers();
});

function render_button(
    options: Parameters<typeof create_tooltip>[0],
    content: (shown_at: Date) => JSX.Element = () => "Star",
): {button: HTMLButtonElement; tooltip: () => HTMLElement | null; controller: TooltipController} {
    const container = document.createElement("div");
    document.body.append(container);
    let controller: TooltipController | undefined;
    dispose = render(() => {
        controller = create_tooltip(options);
        const tooltip = controller;
        return (
            <>
                <button
                    type="button"
                    class="anchor"
                    aria-describedby={tooltip.described_by()}
                    {...tooltip.anchor_props}
                >
                    ★
                </button>
                <tooltip.Tooltip>{content}</tooltip.Tooltip>
            </>
        );
    }, container);
    flush();
    return {
        button: container.querySelector(".anchor")!,
        tooltip: () => document.querySelector<HTMLElement>("[role='tooltip']"),
        controller: controller!,
    };
}

function pointer(type: string, pointer_type = "mouse"): Event {
    const event = new Event(type, {bubbles: true});
    Object.defineProperty(event, "pointerType", {value: pointer_type});
    return event;
}

describe("create_tooltip", () => {
    it("shows after the hover delay and hides when the pointer leaves", () => {
        vi.useFakeTimers();
        const {button, tooltip} = render_button({placement: "top", delay_ms: 100});
        button.dispatchEvent(pointer("pointerenter"));
        flush();
        expect(tooltip()).toBeNull();
        vi.advanceTimersByTime(100);
        flush();
        expect(tooltip()?.textContent).toBe("Star");
        expect(button.getAttribute("aria-describedby")).toBe(tooltip()?.id);

        button.dispatchEvent(pointer("pointerleave"));
        flush();
        expect(tooltip()).toBeNull();
        expect(button.hasAttribute("aria-describedby")).toBe(false);
    });

    it("shows at once with no delay, and not for touch", () => {
        const {button, tooltip} = render_button({placement: "left", delay_ms: 0});
        button.dispatchEvent(pointer("pointerenter", "touch"));
        flush();
        expect(tooltip()).toBeNull();
        button.dispatchEvent(pointer("pointerenter"));
        flush();
        expect(tooltip()).not.toBeNull();
    });

    it("waits for the move of a pointer that something came under", () => {
        install_pointer_moved(window);
        const {button, tooltip} = render_button({placement: "top", delay_ms: 0});
        const send = (type: string, x: number): void => {
            button.dispatchEvent(new PointerEvent(type, {bubbles: true, clientX: x}));
            flush();
        };
        send("pointermove", 5);
        send("pointerenter", 5);
        expect(tooltip()).toBeNull();
        send("pointerleave", 5);
        send("pointermove", 6);
        expect(tooltip()).toBeNull();
        send("pointerenter", 6);
        send("pointermove", 7);
        expect(tooltip()).not.toBeNull();
    });

    it("does not show if the pointer leaves before the delay", () => {
        vi.useFakeTimers();
        const {button, tooltip} = render_button({placement: "top"});
        button.dispatchEvent(pointer("pointerenter"));
        button.dispatchEvent(pointer("pointerleave"));
        vi.advanceTimersByTime(1000);
        flush();
        expect(tooltip()).toBeNull();
    });

    it("shows on keyboard focus and hides on blur", () => {
        const {button, tooltip} = render_button({placement: "top"});
        const matches = vi.spyOn(button, "matches").mockReturnValue(true);
        mark_keyboard_used();
        button.focus();
        flush();
        expect(matches).toHaveBeenCalledWith(":focus-visible");
        expect(tooltip()).not.toBeNull();
        button.blur();
        flush();
        expect(tooltip()).toBeNull();
    });

    it("does not show on focus that the app moves before any key is pressed", () => {
        document.documentElement.classList.remove("keyboard-used");
        const {button, tooltip} = render_button({placement: "top"});
        vi.spyOn(button, "matches").mockReturnValue(true);
        button.focus();
        flush();
        expect(tooltip()).toBeNull();
    });

    it("does not show on what gets the focus as it opens", () => {
        const {button, tooltip} = render_button({placement: "top"});
        vi.spyOn(button, "matches").mockReturnValue(true);
        mark_keyboard_used();
        const popover = button.parentElement!;
        popover.setAttribute("popover", "manual");
        button.dispatchEvent(new FocusEvent("focus", {relatedTarget: document.body}));
        flush();
        expect(tooltip()).toBeNull();
        button.dispatchEvent(new FocusEvent("focus", {relatedTarget: popover}));
        flush();
        expect(tooltip()).not.toBeNull();
    });

    it("does not show on focus from a click", () => {
        const {button, tooltip} = render_button({placement: "top"});
        vi.spyOn(button, "matches").mockReturnValue(false);
        button.focus();
        flush();
        expect(tooltip()).toBeNull();
    });

    it("hides on a press, on a key and on scroll", () => {
        const {button, tooltip, controller} = render_button({placement: "top"});
        controller.show(button);
        flush();
        button.dispatchEvent(pointer("pointerdown"));
        flush();
        expect(tooltip()).toBeNull();

        controller.show(button);
        flush();
        const escape = new KeyboardEvent("keydown", {key: "Escape", bubbles: true});
        button.dispatchEvent(escape);
        flush();
        expect(tooltip()).toBeNull();
        // Esc still reaches the hotkeys.
        expect(escape.defaultPrevented).toBe(false);

        controller.show(button);
        flush();
        document.dispatchEvent(new KeyboardEvent("keydown", {key: "j"}));
        flush();
        expect(tooltip()).toBeNull();

        controller.show(button);
        flush();
        window.dispatchEvent(new Event("scroll"));
        flush();
        expect(tooltip()).toBeNull();
    });

    it("stays when something else scrolls", () => {
        const {button, tooltip, controller} = render_button({placement: "top"});
        const list = document.createElement("div");
        document.body.append(list);
        controller.show(button);
        flush();
        list.dispatchEvent(new Event("scroll"));
        flush();
        expect(tooltip()).not.toBeNull();
        button.parentElement!.dispatchEvent(new Event("scroll"));
        flush();
        expect(tooltip()).toBeNull();
    });

    it("builds its content each time it shows", () => {
        vi.useFakeTimers();
        vi.setSystemTime(new Date(1000));
        const [suffix, set_suffix] = createSignal("");
        const {button, tooltip, controller} = render_button(
            {placement: "top"},
            (shown_at) => `${shown_at.getTime()}${suffix()}`,
        );
        controller.show(button);
        flush();
        expect(tooltip()?.textContent).toBe("1000");
        set_suffix("!");
        flush();
        expect(tooltip()?.textContent).toBe("1000!");
        controller.hide();
        vi.setSystemTime(new Date(5000));
        controller.show(button);
        flush();
        expect(tooltip()?.textContent).toBe("5000!");
    });
});

describe("compute_tooltip_position", () => {
    const viewport = {width: 1000, height: 800};
    const size = {width: 100, height: 40};

    it("centers the tooltip on the preferred side", () => {
        const anchor = {left: 400, top: 300, right: 500, bottom: 330};
        expect(compute_tooltip_position(anchor, size, viewport, "top")).toEqual({
            left: 400,
            top: 254,
            side: "top",
        });
        expect(compute_tooltip_position(anchor, size, viewport, "left")).toEqual({
            left: 294,
            top: 295,
            side: "left",
        });
    });

    it("flips to the other side when it does not fit", () => {
        const anchor = {left: 50, top: 10, right: 150, bottom: 40};
        expect(compute_tooltip_position(anchor, size, viewport, "left").side).toBe("right");
        expect(compute_tooltip_position(anchor, size, viewport, "top")).toEqual({
            left: 50,
            top: 46,
            side: "bottom",
        });
    });

    it("shifts the tooltip into the window", () => {
        const anchor = {left: 960, top: 400, right: 1000, bottom: 420};
        expect(compute_tooltip_position(anchor, size, viewport, "bottom").left).toBe(894);
    });
});
