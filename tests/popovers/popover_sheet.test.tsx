import {render} from "@solidjs/web";
import {Show, createSignal, flush} from "solid-js";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {InfoIcon} from "../../src/icons.tsx";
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
                    <PopoverMenuItem icon={InfoIcon} label="First" />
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

    it("close with a tap outside that does nothing else", () => {
        const {popover} = open_popover();
        const behind = document.createElement("button");
        const on_click = vi.fn();
        behind.addEventListener("click", on_click);
        document.body.append(behind);
        const press = (target: Element): void => {
            target.dispatchEvent(new MouseEvent("pointerdown", {bubbles: true}));
            flush();
        };
        press(scrim()!);
        expect(popover()).toBeNull();
        // The browser gives the rest of the tap to what is there now.
        behind.click();
        expect(on_click).not.toHaveBeenCalled();
        behind.click();
        expect(on_click).toHaveBeenCalledTimes(1);
    });

    it("leave the next tap alone after a long press outside", () => {
        const {popover} = open_popover();
        const behind = document.createElement("button");
        const on_click = vi.fn();
        behind.addEventListener("click", on_click);
        document.body.append(behind);
        behind.dispatchEvent(new MouseEvent("pointerdown", {bubbles: true}));
        flush();
        expect(popover()).toBeNull();
        behind.dispatchEvent(new MouseEvent("pointerdown", {bubbles: true}));
        behind.click();
        expect(on_click).toHaveBeenCalledTimes(1);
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

    it("place a popover again once late content changes its size", () => {
        const observers = new Set<() => void>();
        vi.stubGlobal(
            "ResizeObserver",
            class {
                callback: () => void;
                constructor(callback: () => void) {
                    this.callback = callback;
                }
                observe(): void {
                    observers.add(this.callback);
                }
                disconnect(): void {
                    observers.delete(this.callback);
                }
            },
        );
        set_window_width(1024);
        const element = document.createElement("div");
        const place = vi.fn();
        place_popover(element, place);
        place_popover(element, place);
        expect(observers).toHaveLength(1);
        place.mockClear();
        const [on_size_change] = observers;
        on_size_change!();
        expect(place).toHaveBeenCalledTimes(1);
        // A sheet takes the size of what it holds.
        set_window_width(375);
        on_size_change!();
        expect(place).toHaveBeenCalledTimes(1);
        end_popover(element);
        expect(observers).toHaveLength(0);
        // The query stubbed for all tests stays.
        vi.stubGlobal("ResizeObserver", undefined);
    });

    it("stay without their anchor, which a popover on a wide screen follows", () => {
        for (const [width, stays] of [
            [375, true],
            [1024, false],
        ] as const) {
            set_window_width(width);
            const {popover, close} = open_popover();
            document.querySelector("button")!.remove();
            // As when a phone's keyboard opens.
            window.dispatchEvent(new Event("resize"));
            flush();
            expect(popover() !== null).toBe(stays);
            close();
        }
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
