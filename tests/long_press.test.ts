// @vitest-environment jsdom

import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {LONG_PRESS_MS, LONG_PRESS_SLOP_PX, watch_long_press} from "../src/long_press.ts";

let root: HTMLElement;
let row: HTMLElement;
let link: HTMLElement;
let pressed: HTMLElement[];
let stop: () => void;

beforeEach(() => {
    vi.useFakeTimers();
    root = document.createElement("div");
    root.innerHTML =
        '<div class="row"><p class="text">Hello</p><a class="link" href="#feed">a link</a></div>';
    document.body.append(root);
    row = root.querySelector(".row")!;
    link = root.querySelector(".link")!;
    pressed = [];
    stop = watch_long_press(root, ".row", (target) => {
        pressed.push(target);
    });
});

afterEach(() => {
    stop();
    root.remove();
    vi.useRealTimers();
});

function pointer(
    type: string,
    target: Element,
    options: {x?: number; y?: number; pointerType?: string; time?: number} = {},
): PointerEvent {
    const event = new PointerEvent(type, {
        bubbles: true,
        cancelable: true,
        pointerType: options.pointerType ?? "touch",
        isPrimary: true,
        clientX: options.x ?? 10,
        clientY: options.y ?? 10,
    });
    if (options.time !== undefined) {
        Object.defineProperty(event, "timeStamp", {value: options.time});
    }
    target.dispatchEvent(event);
    return event;
}

function click(target: Element, detail = 1): MouseEvent {
    const event = new MouseEvent("click", {bubbles: true, cancelable: true, detail});
    target.dispatchEvent(event);
    return event;
}

function contextmenu(target: Element): MouseEvent {
    const event = new MouseEvent("contextmenu", {bubbles: true, cancelable: true});
    target.dispatchEvent(event);
    return event;
}

describe("watch_long_press", () => {
    it("fires once a finger stays down for the delay", () => {
        const text = row.querySelector(".text")!;
        pointer("pointerdown", text);
        vi.advanceTimersByTime(LONG_PRESS_MS - 1);
        expect(pressed).toEqual([]);
        vi.advanceTimersByTime(1);
        expect(pressed).toEqual([row]);
    });

    it("fires as the finger lifts when the page was too busy for the timer", () => {
        pointer("pointerdown", row, {time: 100});
        pointer("pointerup", row, {time: 100 + LONG_PRESS_MS});
        expect(pressed).toEqual([row]);
        expect(click(row).defaultPrevented).toBe(true);
        vi.advanceTimersByTime(LONG_PRESS_MS);
        expect(pressed).toEqual([row]);

        // Not for a tap, or a touch that became a scroll.
        pointer("pointerdown", row, {time: 2000});
        pointer("pointerup", row, {time: 2000 + LONG_PRESS_MS - 1});
        pointer("pointerdown", row, {time: 4000});
        pointer("pointercancel", row, {time: 4000 + LONG_PRESS_MS});
        vi.advanceTimersByTime(LONG_PRESS_MS);
        expect(pressed).toEqual([row]);
    });

    it("keeps the click and the browser's menu from the long press", () => {
        const text = row.querySelector(".text")!;
        pointer("pointerdown", text);
        expect(contextmenu(text).defaultPrevented).toBe(true);
        vi.advanceTimersByTime(LONG_PRESS_MS);
        pointer("pointerup", text);
        const on_click = vi.fn();
        row.addEventListener("click", on_click);
        expect(click(text).defaultPrevented).toBe(true);
        expect(on_click).not.toHaveBeenCalled();
        // The next tap clicks again.
        pointer("pointerdown", text);
        pointer("pointerup", text);
        expect(click(text).defaultPrevented).toBe(false);
        expect(on_click).toHaveBeenCalledOnce();
    });

    it("keeps the click from what opened under the finger", () => {
        pointer("pointerdown", row);
        vi.advanceTimersByTime(LONG_PRESS_MS);
        pointer("pointerup", row);
        const menu = document.createElement("button");
        document.body.append(menu);
        expect(click(menu).defaultPrevented).toBe(true);
        menu.remove();
    });

    it("leaves a click from the keyboard alone after a long press", () => {
        pointer("pointerdown", row);
        vi.advanceTimersByTime(LONG_PRESS_MS);
        expect(click(row, 0).defaultPrevented).toBe(false);
    });

    it("does not fire for a tap, which lifts early", () => {
        pointer("pointerdown", row);
        vi.advanceTimersByTime(LONG_PRESS_MS / 2);
        pointer("pointerup", row);
        vi.advanceTimersByTime(LONG_PRESS_MS);
        expect(pressed).toEqual([]);
        expect(click(row).defaultPrevented).toBe(false);
    });

    it("does not fire for a scroll", () => {
        pointer("pointerdown", row, {x: 10, y: 10});
        pointer("pointermove", row, {x: 10, y: 10 + LONG_PRESS_SLOP_PX});
        vi.advanceTimersByTime(LONG_PRESS_MS / 2);
        pointer("pointermove", row, {x: 10, y: 11 + LONG_PRESS_SLOP_PX});
        vi.advanceTimersByTime(LONG_PRESS_MS);
        expect(pressed).toEqual([]);

        pointer("pointerdown", row);
        pointer("pointercancel", row);
        vi.advanceTimersByTime(LONG_PRESS_MS);
        expect(pressed).toEqual([]);
        expect(contextmenu(row).defaultPrevented).toBe(false);
    });

    it("leaves mice, links and elements outside the selector to the browser", () => {
        pointer("pointerdown", row, {pointerType: "mouse"});
        vi.advanceTimersByTime(LONG_PRESS_MS);
        pointer("pointerdown", link);
        expect(contextmenu(link).defaultPrevented).toBe(false);
        vi.advanceTimersByTime(LONG_PRESS_MS);
        pointer("pointerdown", root);
        vi.advanceTimersByTime(LONG_PRESS_MS);
        expect(pressed).toEqual([]);
    });

    it("stops watching", () => {
        pointer("pointerdown", row);
        stop();
        vi.advanceTimersByTime(LONG_PRESS_MS);
        pointer("pointerdown", row);
        vi.advanceTimersByTime(LONG_PRESS_MS);
        expect(pressed).toEqual([]);
    });
});
