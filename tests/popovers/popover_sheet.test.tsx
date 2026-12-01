import {render} from "@solidjs/web";
import {Show, createSignal, flush} from "solid-js";
import {afterEach, beforeEach, describe, expect, it} from "vitest";

import {Popover, PopoverMenuItem} from "../../src/popovers/popover.tsx";
import {end_popover, is_sheet_mode, place_popover} from "../../src/popovers/popover_sheet.ts";
import {set_window_width, stub_media_queries} from "../fixtures/media_query.ts";
import {stub_popover_api} from "../fixtures/popover.ts";

let dispose: (() => void) | undefined;

beforeEach(() => {
    stub_popover_api();
    // The module reads its media query once, so each test resizes
    // the window of the first stub.
    if (typeof window.matchMedia !== "function") {
        stub_media_queries(375);
    }
    set_window_width(375);
});

afterEach(() => {
    dispose?.();
    dispose = undefined;
    document.body.replaceChildren();
});

function scrim(): Element | null {
    return document.querySelector(".popover-sheet-scrim");
}

function open_popover(): {popover: () => HTMLElement | null; close: () => void} {
    const anchor = document.createElement("button");
    document.body.append(anchor);
    anchor.getBoundingClientRect = () => DOMRect.fromRect({x: 100, y: 100, width: 20, height: 20});
    const container = document.createElement("div");
    document.body.append(container);
    const [open, set_open] = createSignal(true);
    dispose = render(
        () => (
            <Show when={open()}>
                <Popover
                    anchor={anchor}
                    placement="bottom-start"
                    label="Things"
                    role="menu"
                    class="test-popover"
                    on_close={() => {
                        set_open(false);
                    }}
                >
                    <PopoverMenuItem icon={<span />} label="First" />
                </Popover>
            </Show>
        ),
        container,
    );
    flush();
    return {
        popover: () => container.querySelector(".test-popover"),
        close() {
            set_open(false);
            flush();
        },
    };
}

describe("popover sheets", () => {
    it("are on for screens narrower than Zulip's md breakpoint", () => {
        expect(is_sheet_mode()).toBe(true);
        set_window_width(767);
        expect(is_sheet_mode()).toBe(true);
        set_window_width(768);
        expect(is_sheet_mode()).toBe(false);
    });

    it("show a popover as a sheet over a scrim on a narrow screen", () => {
        const {popover, close} = open_popover();
        const element = popover()!;
        expect(element.classList).toContain("popover-sheet");
        expect(element.style.left).toBe("");
        expect(element.style.top).toBe("");
        expect(scrim()).not.toBeNull();
        close();
        expect(scrim()).toBeNull();
    });

    it("place a popover by its anchor on a wide screen", () => {
        set_window_width(1024);
        const {popover} = open_popover();
        const element = popover()!;
        expect(element.classList).not.toContain("popover-sheet");
        expect(element.style.top).toBe("126px");
        expect(element.style.left).toBe("100px");
        expect(scrim()).toBeNull();
    });

    it("follow the window across the breakpoint", () => {
        const {popover} = open_popover();
        const element = popover()!;
        set_window_width(1024);
        expect(element.classList).not.toContain("popover-sheet");
        expect(element.style.left).toBe("100px");
        expect(scrim()).toBeNull();
        set_window_width(400);
        expect(element.classList).toContain("popover-sheet");
        expect(element.style.left).toBe("");
        expect(scrim()).not.toBeNull();
    });

    it("keep the scrim while any sheet is open", () => {
        const first = document.createElement("div");
        const second = document.createElement("div");
        const placed: string[] = [];
        first.style.setProperty("bottom", "10px");
        place_popover(first, () => {
            placed.push("first");
        });
        place_popover(second, () => {
            placed.push("second");
        });
        expect(first.style.bottom).toBe("");
        expect(placed).toEqual([]);
        end_popover(first);
        expect(first.classList).not.toContain("popover-sheet");
        expect(scrim()).not.toBeNull();
        end_popover(second);
        expect(scrim()).toBeNull();
        // An ended popover no longer follows the window.
        set_window_width(1024);
        expect(placed).toEqual([]);
    });
});
