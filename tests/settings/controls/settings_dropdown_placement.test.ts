// @vitest-environment jsdom

import {createRoot} from "solid-js";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {
    create_dropdown_placement,
    place_dropdown_list,
} from "../../../src/settings/controls/settings_dropdown_placement.ts";

describe("place_dropdown_list", () => {
    const at = (top: number): {left: number; top: number; bottom: number} => ({
        left: 40,
        top,
        bottom: top + 30,
    });

    it("goes down over the button where the full list fits", () => {
        expect(place_dropdown_list(at(100), 800, true)).toEqual({
            top: 100,
            bottom: undefined,
            list_height: 210,
        });
    });

    it("goes to the side with more room elsewhere", () => {
        expect(place_dropdown_list(at(700), 800, true)).toEqual({
            top: undefined,
            bottom: 100,
            list_height: 210,
        });
        // A low window shortens the list; the filter needs room too.
        expect(place_dropdown_list(at(100), 260, true)).toEqual({
            top: 100,
            bottom: undefined,
            list_height: 102,
        });
        expect(place_dropdown_list(at(150), 260, false)).toEqual({
            top: undefined,
            bottom: 110,
            list_height: 142,
        });
    });
});

describe("create_dropdown_placement", () => {
    let button: HTMLButtonElement;
    let popover: HTMLElement;
    let button_top: number;

    beforeEach(() => {
        button_top = 100;
        button = document.createElement("button");
        button.getBoundingClientRect = () => new DOMRect(40, button_top, 120, 30);
        popover = document.createElement("div");
        popover.append(document.createElement("input"));
        document.body.append(button, popover);
        vi.stubGlobal("innerHeight", 800);
    });

    afterEach(() => {
        vi.unstubAllGlobals();
        document.body.replaceChildren();
    });

    function create(get_popover: () => HTMLElement | undefined = () => popover): {
        on_leave: ReturnType<typeof vi.fn<() => void>>;
        placement: ReturnType<typeof create_dropdown_placement>;
        dispose: () => void;
    } {
        const on_leave = vi.fn<() => void>();
        return createRoot((dispose) => ({
            on_leave,
            placement: create_dropdown_placement({
                get_button: () => button,
                get_popover,
                has_search: () => true,
                on_leave,
                on_dismiss: vi.fn(),
            }),
            dispose,
        }));
    }

    it("places the list, below or above", () => {
        const {placement, dispose} = create();
        placement.start();
        expect(popover.style.top).toBe("100px");
        expect(popover.style.bottom).toBe("auto");
        expect(popover.style.getPropertyValue("--settings-dropdown-list-height")).toBe("210px");
        button_top = 700;
        window.dispatchEvent(new Event("resize"));
        expect(popover.style.top).toBe("auto");
        expect(popover.style.bottom).toBe("100px");
        dispose();

        // The list may be gone already.
        const closed = create(() => undefined);
        closed.placement.start();
        closed.dispose();
    });

    it("follows the button until it stops", () => {
        const {placement, on_leave, dispose} = create();
        placement.start();
        button_top = 120;
        window.dispatchEvent(new Event("resize"));
        expect(popover.style.top).toBe("120px");
        button_top = 140;
        document.dispatchEvent(new Event("scroll"));
        expect(popover.style.top).toBe("140px");
        // Scrolling the list itself moves nothing.
        button_top = 160;
        popover.firstElementChild!.dispatchEvent(new Event("scroll"));
        expect(popover.style.top).toBe("140px");

        dispose();
        window.dispatchEvent(new Event("resize"));
        expect(popover.style.top).toBe("140px");
        expect(on_leave).not.toHaveBeenCalled();
    });

    it("leaves on a press outside, and once the button is gone", () => {
        const {placement, on_leave, dispose} = create();
        placement.start();
        for (const inside of [button, popover.firstElementChild!]) {
            inside.dispatchEvent(new Event("pointerdown", {bubbles: true}));
        }
        expect(on_leave).not.toHaveBeenCalled();
        document.body.dispatchEvent(new Event("pointerdown", {bubbles: true}));
        expect(on_leave).toHaveBeenCalledTimes(1);
        button.remove();
        window.dispatchEvent(new Event("resize"));
        expect(on_leave).toHaveBeenCalledTimes(2);
        placement.stop();
        document.body.dispatchEvent(new Event("pointerdown", {bubbles: true}));
        expect(on_leave).toHaveBeenCalledTimes(2);
        dispose();
    });
});
