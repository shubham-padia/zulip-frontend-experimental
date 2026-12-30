// @vitest-environment jsdom

import {expect, it} from "vitest";

import {has_pointer_moved, install_pointer_moved} from "../src/pointer_moved.ts";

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
