// @vitest-environment jsdom

import {describe, expect, it, vi} from "vitest";

import {place_beside_button} from "../../src/popovers/beside_button.ts";
import {follow_size} from "../../src/popovers/follow_size.ts";

// jsdom's window is 768 pixels tall.
function place(options: {button_top: number; picker_height: number}): CSSStyleDeclaration {
    const picker = document.createElement("div");
    Object.defineProperty(picker, "offsetHeight", {value: options.picker_height});
    const button = document.createElement("button");
    button.getBoundingClientRect = () => new DOMRect(20, options.button_top, 100, 30);
    place_beside_button(picker, button);
    return picker.style;
}

describe("place_beside_button", () => {
    it("opens above the button", () => {
        const style = place({button_top: 500, picker_height: 400});
        expect(style.bottom).toBe("274px");
        expect(style.top).toBe("auto");
        expect(style.left).toBe("20px");
    });

    it("opens below where only there is room", () => {
        const style = place({button_top: 100, picker_height: 400});
        expect(style.top).toBe("136px");
        expect(style.bottom).toBe("auto");
    });

    it("covers the button where neither side has room", () => {
        // 8 pixels are left at the window's edge.
        expect(place({button_top: 500, picker_height: 600}).bottom).toBe("160px");
        expect(place({button_top: 200, picker_height: 600}).top).toBe("160px");
        expect(place({button_top: 500, picker_height: 760}).bottom).toBe("8px");
    });
});

describe("follow_size", () => {
    it("places the popover again when the window changes size", () => {
        const place_popover = vi.fn();
        const stop = follow_size(document.createElement("div"), place_popover);
        window.dispatchEvent(new Event("resize"));
        expect(place_popover).toHaveBeenCalledTimes(1);
        stop();
        window.dispatchEvent(new Event("resize"));
        expect(place_popover).toHaveBeenCalledTimes(1);
    });
});
