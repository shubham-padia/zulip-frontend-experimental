// @vitest-environment jsdom

import {expect, it, vi} from "vitest";

import {
    has_pointer_moved,
    install_pointer_moved,
    on_next_pointer_move,
} from "../src/pointer_moved.ts";

it("tells a move from an event for a still pointer", () => {
    install_pointer_moved(window);
    const moved: boolean[] = [];
    document.body.addEventListener("pointermove", (event) => {
        moved.push(has_pointer_moved(event));
    });
    for (const [type, x] of [
        ["pointermove", 5],
        ["pointermove", 5],
        ["pointermove", 6],
        ["pointerdown", 9],
        ["pointermove", 9],
    ] as const) {
        document.body.dispatchEvent(
            new PointerEvent(type, {bubbles: true, clientX: x, clientY: 0}),
        );
    }
    expect(moved).toEqual([true, false, true, false]);
});

it("calls back once at the next move", () => {
    const move = (x: number): void => {
        window.dispatchEvent(new PointerEvent("pointermove", {clientX: x, clientY: 0}));
    };
    move(20);
    const callback = vi.fn();
    const stopped = vi.fn();
    on_next_pointer_move(callback);
    on_next_pointer_move(stopped)();
    move(20);
    expect(callback).not.toHaveBeenCalled();
    move(21);
    move(22);
    expect(callback).toHaveBeenCalledOnce();
    expect(stopped).not.toHaveBeenCalled();
});
