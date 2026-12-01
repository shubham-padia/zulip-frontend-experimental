import {expect, it} from "vitest";

import {tooltip_position} from "../../src/message_feed/hover_tooltip.tsx";

const viewport = {width: 1000, height: 800};
const size = {width: 100, height: 26};

it("centers the tooltip below its anchor", () => {
    expect(tooltip_position({left: 200, top: 100, width: 40, bottom: 124}, size, viewport)).toEqual(
        {left: 170, top: 130},
    );
});

it("keeps the tooltip inside the window", () => {
    expect(tooltip_position({left: 0, top: 100, width: 20, bottom: 124}, size, viewport).left).toBe(
        6,
    );
    expect(
        tooltip_position({left: 990, top: 100, width: 10, bottom: 124}, size, viewport).left,
    ).toBe(894);
});

it("goes above an anchor at the bottom of the window", () => {
    expect(
        tooltip_position({left: 200, top: 760, width: 40, bottom: 784}, size, viewport).top,
    ).toBe(728);
});
