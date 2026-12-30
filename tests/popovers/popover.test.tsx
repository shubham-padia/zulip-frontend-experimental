import type {JSX} from "@solidjs/web";
import {render} from "@solidjs/web";
import {Show, createSignal, flush} from "solid-js";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {InfoIcon} from "../../src/icons.tsx";
import type {PopoverAnchor, PopoverCloseReason} from "../../src/popovers/popover.tsx";
import {Popover, PopoverMenuItem, PopoverMenuSeparator} from "../../src/popovers/popover.tsx";
import type {PopoverPlacement} from "../../src/popovers/popover_position.ts";
import {compute_popover_position, room_beside_anchor} from "../../src/popovers/popover_position.ts";
import {drop_on_page} from "../fixtures/drop.ts";
import {is_popover_open, stub_popover_api} from "../fixtures/popover.ts";

const viewport = {width: 1000, height: 800};
const size = {width: 200, height: 300};

function rect(left: number, top: number, width = 20, height = 20): DOMRect {
    return DOMRect.fromRect({x: left, y: top, width, height});
}

describe("compute_popover_position", () => {
    const place = (
        anchor: DOMRect,
        placement: PopoverPlacement,
    ): ReturnType<typeof compute_popover_position> =>
        compute_popover_position(anchor, size, viewport, placement);

    it("opens below the anchor, at its start or end", () => {
        expect(place(rect(100, 100), "bottom-start")).toMatchObject({left: 100, top: 126});
        expect(place(rect(100, 100), "bottom-end")).toMatchObject({left: 8, top: 126});
        expect(place(rect(400, 100), "bottom-end")).toMatchObject({left: 220, top: 126});
    });

    it("flips above the anchor when there is no room below", () => {
        expect(place(rect(100, 600), "bottom-start")).toMatchObject({top: 294});
        // With no room above either, it stays below and shifts up.
        expect(
            compute_popover_position(
                rect(100, 300),
                {width: 200, height: 600},
                viewport,
                "bottom-start",
            ),
        ).toMatchObject({top: 192});
    });

    it("opens beside the anchor, flipping to the other side", () => {
        expect(place(rect(100, 100), "right-start")).toMatchObject({left: 126, top: 100});
        expect(place(rect(900, 100), "right-start")).toMatchObject({left: 694});
        expect(place(rect(500, 100), "left-start")).toMatchObject({left: 294, top: 100});
        expect(place(rect(100, 100), "left-start")).toMatchObject({left: 126});
    });

    it("shifts into the window", () => {
        expect(place(rect(950, 100), "bottom-start")).toMatchObject({left: 792});
        expect(place(rect(100, 700), "right-start")).toMatchObject({top: 492});
    });

    it("grows from the anchor's center", () => {
        expect(place(rect(100, 100), "bottom-start")).toMatchObject({origin_x: 10, origin_y: 0});
        expect(place(rect(100, 600), "bottom-start")).toMatchObject({origin_x: 10, origin_y: 300});
    });
});

describe("room_beside_anchor", () => {
    it("prefers the room below, unless it is little and there is more above", () => {
        expect(room_beside_anchor(rect(0, 100), 800)).toEqual({side: "below", height: 666});
        expect(room_beside_anchor(rect(0, 440), 800)).toEqual({side: "below", height: 326});
        expect(room_beside_anchor(rect(0, 500), 800)).toEqual({side: "above", height: 486});
    });

    it("gives up in a window that is too low", () => {
        expect(room_beside_anchor(rect(0, 150), 320)).toBeUndefined();
    });
});

let dispose: (() => void) | undefined;
let container: HTMLElement | undefined;

beforeEach(() => {
    stub_popover_api();
});

afterEach(() => {
    dispose?.();
    dispose = undefined;
    container?.remove();
    document.body.replaceChildren();
});

function mount(ui: () => JSX.Element): HTMLElement {
    container = document.createElement("div");
    document.body.append(container);
    dispose = render(ui, container);
    flush();
    return container;
}

function setup(
    anchor_kind: "element" | "point" = "element",
    on_first?: () => void,
): {
    anchor: HTMLButtonElement;
    popover: () => HTMLElement | null;
    closes: PopoverCloseReason[];
    chosen: string[];
    set_open: (open: boolean) => void;
} {
    const anchor = document.createElement("button");
    anchor.textContent = "Open";
    document.body.append(anchor);
    anchor.getBoundingClientRect = () => rect(100, 100);
    const [open, set_open] = createSignal(true);
    const closes: PopoverCloseReason[] = [];
    const chosen: string[] = [];
    const popover_anchor: PopoverAnchor =
        anchor_kind === "element" ? anchor : {element: anchor, x: -60, y: -50};
    const root = mount(() => (
        <Show when={open()}>
            <Popover
                anchor={popover_anchor}
                placement="bottom-start"
                label="Things"
                role="menu"
                class="test-popover"
                on_close={(reason) => {
                    closes.push(reason);
                    set_open(false);
                }}
            >
                <PopoverMenuItem
                    icon={InfoIcon}
                    label="First"
                    on_click={() => {
                        chosen.push("first");
                        on_first?.();
                    }}
                />
                <PopoverMenuSeparator />
                <PopoverMenuItem icon={InfoIcon} label="Second" href="#feed" />
                <PopoverMenuItem
                    icon={InfoIcon}
                    label="Third"
                    keep_open
                    danger
                    on_click={() => {
                        chosen.push("third");
                    }}
                />
            </Popover>
        </Show>
    ));
    return {
        anchor,
        popover: () => root.querySelector(".test-popover"),
        closes,
        chosen,
        set_open(value) {
            set_open(value);
            flush();
        },
    };
}

function press(key: string, options: KeyboardEventInit = {}): KeyboardEvent {
    const event = new KeyboardEvent("keydown", {key, bubbles: true, cancelable: true, ...options});
    document.activeElement!.dispatchEvent(event);
    flush();
    return event;
}

function items(popover: HTMLElement): HTMLElement[] {
    return [...popover.querySelectorAll<HTMLElement>(".popover-menu-item")];
}

describe("Popover", () => {
    it("opens in the top layer by its anchor, and focuses its first item", () => {
        const {popover} = setup();
        const element = popover()!;
        expect(is_popover_open(element)).toBe(true);
        expect(element.getAttribute("role")).toBe("menu");
        expect(element.getAttribute("aria-label")).toBe("Things");
        expect(element.style.top).toBe("126px");
        expect(element.style.left).toBe("100px");
        expect(document.activeElement).toBe(items(element)[0]);
        expect(items(element).map((item) => item.getAttribute("role"))).toEqual([
            "menuitem",
            "menuitem",
            "menuitem",
        ]);
        expect(items(element)[2]!.classList).toContain("popover-menu-item-danger");
    });

    it("opens at a point", () => {
        const {popover} = setup("point");
        expect(popover()!.style.top).toBe("56px");
        expect(popover()!.style.left).toBe("40px");
    });

    it("moves between items with the arrow keys, wrapping around", () => {
        const {popover} = setup();
        const menu_items = items(popover()!);
        expect(press("ArrowDown").defaultPrevented).toBe(true);
        expect(document.activeElement).toBe(menu_items[1]);
        press("ArrowDown");
        press("ArrowDown");
        expect(document.activeElement).toBe(menu_items[0]);
        press("ArrowUp");
        expect(document.activeElement).toBe(menu_items[2]);
        press("Home");
        expect(document.activeElement).toBe(menu_items[0]);
        press("End");
        expect(document.activeElement).toBe(menu_items[2]);
        expect(press("x").defaultPrevented).toBe(false);
    });

    it("leaves the items of a popover inside it to that one", () => {
        const [is_inner_open, set_inner_open] = createSignal(false);
        const root = mount(() => (
            <Popover
                anchor={document.body}
                placement="bottom-start"
                label="Outer"
                role="menu"
                class="outer"
                on_close={vi.fn()}
            >
                <PopoverMenuItem icon={InfoIcon} label="One" keep_open />
                <Show when={is_inner_open()}>
                    <Popover
                        anchor={document.querySelector<HTMLElement>(".outer")!}
                        placement="right-start"
                        label="Inner"
                        role="dialog"
                        class="inner"
                        on_close={() => {
                            set_inner_open(false);
                        }}
                    >
                        <PopoverMenuItem icon={InfoIcon} label="Two" />
                        <PopoverMenuItem icon={InfoIcon} label="Three" />
                    </Popover>
                </Show>
                <PopoverMenuItem icon={InfoIcon} label="Four" keep_open />
            </Popover>
        ));
        set_inner_open(true);
        flush();
        const focused = (): string | null => document.activeElement!.textContent;
        expect(focused()).toBe("Two");
        press("ArrowDown");
        expect(focused()).toBe("Three");
        press("ArrowDown");
        expect(focused()).toBe("Two");
        items(root)[0]!.focus();
        press("ArrowDown");
        expect(focused()).toBe("Four");

        // What the inner one opened beside may still have been growing.
        const inner = root.querySelector<HTMLElement>(".inner")!;
        inner.style.left = "0px";
        root.querySelector(".outer")!.dispatchEvent(new Event("animationend"));
        expect(inner.style.left).not.toBe("0px");
    });

    it("moves between items with J and K, as Zulip does", () => {
        const {popover} = setup();
        const menu_items = items(popover()!);
        expect(press("j").defaultPrevented).toBe(true);
        expect(document.activeElement).toBe(menu_items[1]);
        press("J");
        expect(document.activeElement).toBe(menu_items[2]);
        press("k");
        expect(document.activeElement).toBe(menu_items[1]);
        expect(press("j", {ctrlKey: true}).defaultPrevented).toBe(false);
        expect(document.activeElement).toBe(menu_items[1]);
    });

    it("keeps Tab inside the popover", () => {
        const {popover} = setup();
        const menu_items = items(popover()!);
        expect(press("Tab").defaultPrevented).toBe(true);
        expect(document.activeElement).toBe(menu_items[1]);
        press("Tab");
        press("Tab");
        expect(document.activeElement).toBe(menu_items[0]);
        press("Tab", {shiftKey: true});
        expect(document.activeElement).toBe(menu_items[2]);
    });

    it("closes on Esc and returns focus to the anchor", () => {
        const {anchor, popover, closes} = setup();
        const element = popover()!;
        press("Escape");
        expect(closes).toEqual(["escape"]);
        expect(popover()).toBeNull();
        expect(is_popover_open(element)).toBe(false);
        expect(document.activeElement).toBe(anchor);

        // As in Zulip, Ctrl+[ is another name for Esc.
        const at_point = setup("point");
        press("[", {ctrlKey: true});
        expect(at_point.closes).toEqual(["escape"]);
        expect(document.activeElement).toBe(at_point.anchor);
    });

    it("closes on a press outside, but not on one inside or on the anchor", () => {
        const {anchor, popover, closes} = setup();
        items(popover()!)[0]!.dispatchEvent(new PointerEvent("pointerdown", {bubbles: true}));
        anchor.dispatchEvent(new PointerEvent("pointerdown", {bubbles: true}));
        expect(closes).toEqual([]);
        document.body.dispatchEvent(new PointerEvent("pointerdown", {bubbles: true}));
        flush();
        expect(closes).toEqual(["outside"]);
        expect(document.activeElement).not.toBe(anchor);
    });

    it("closes as files are dropped on the page, but not for other drops", () => {
        const {anchor, closes} = setup();
        drop_on_page(["text/plain"]);
        expect(closes).toEqual([]);
        drop_on_page(["Files"]);
        expect(closes).toEqual(["outside"]);
        expect(document.activeElement).not.toBe(anchor);
    });

    it("closes when an item is chosen, unless the item keeps it open", () => {
        const {anchor, popover, closes, chosen} = setup();
        items(popover()!)[2]!.click();
        flush();
        expect(chosen).toEqual(["third"]);
        expect(closes).toEqual([]);
        items(popover()!)[0]!.click();
        flush();
        expect(chosen).toEqual(["third", "first"]);
        expect(closes).toEqual(["item"]);
        expect(document.activeElement).toBe(anchor);
    });

    it("leaves focus where a chosen item moved it", () => {
        const input = document.createElement("textarea");
        document.body.append(input);
        const {anchor, popover, closes} = setup("element", () => {
            input.focus();
        });
        items(popover()!)[0]!.click();
        flush();
        expect(closes).toEqual(["item"]);
        expect(document.activeElement).toBe(input);
        expect(document.activeElement).not.toBe(anchor);
        input.remove();
    });

    it("follows its anchor on scroll, and closes when the anchor goes", () => {
        const {anchor, popover, closes} = setup();
        anchor.getBoundingClientRect = () => rect(100, 50);
        window.dispatchEvent(new Event("scroll"));
        expect(popover()!.style.top).toBe("76px");
        anchor.remove();
        window.dispatchEvent(new Event("resize"));
        flush();
        expect(closes).toEqual(["outside"]);
    });

    it("stays in place when its size changes after its anchor is gone", () => {
        let report_size: (() => void) | undefined;
        vi.stubGlobal(
            "ResizeObserver",
            class {
                observe = vi.fn<() => void>();
                disconnect = vi.fn<() => void>();

                constructor(callback: () => void) {
                    report_size = callback;
                }
            },
        );
        const {anchor, popover} = setup();
        vi.unstubAllGlobals();
        anchor.getBoundingClientRect = () => rect(0, 0, 0, 0);
        anchor.remove();
        report_size!();
        expect(popover()!.style.top).toBe("126px");
        expect(popover()!.style.left).toBe("100px");
    });

    it("stays when its own content scrolls, though the anchor is gone", () => {
        const {anchor, popover, closes} = setup();
        anchor.remove();
        popover()!.dispatchEvent(new Event("scroll"));
        flush();
        expect(closes).toEqual([]);
    });

    it("closes when the user goes elsewhere", () => {
        const {closes} = setup();
        window.history.replaceState(null, "", "#settings/topics");
        window.dispatchEvent(new HashChangeEvent("hashchange"));
        flush();
        expect(closes).toEqual(["outside"]);
        window.history.replaceState(null, "", "#");
    });

    it("leaves room for an anchor that stays in view", () => {
        const anchor = document.createElement("button");
        document.body.append(anchor);
        let anchor_top = 700;
        anchor.getBoundingClientRect = () => rect(100, anchor_top);
        let height = 400;
        vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockImplementation(() => height);
        const root = mount(() => (
            <Popover
                anchor={anchor}
                placement="bottom-start"
                keeps_anchor_in_view={true}
                label="Things"
                role="dialog"
                class="test-popover"
                on_close={vi.fn()}
            >
                Things
            </Popover>
        ));
        const style = root.querySelector<HTMLElement>(".test-popover")!.style;
        const place = (top: number, new_height: number): void => {
            anchor_top = top;
            height = new_height;
            window.dispatchEvent(new Event("resize"));
        };
        vi.stubGlobal("innerHeight", 768);
        place(700, 400);
        // Above the anchor, it does not get lower again.
        expect(style.getPropertyValue("--popover-room")).toBe("686px");
        expect(style.minHeight).toBe("400px");
        expect(style.top).toBe("294px");
        // Not even where its rounded height is a part of a pixel too much.
        place(440.4, 427);
        expect(style.getPropertyValue("--popover-room")).toBe("426.4px");
        expect(Number.parseFloat(style.top)).toBeLessThan(10);
        place(100, 200);
        expect(style.getPropertyValue("--popover-room")).toBe("634px");
        expect(style.minHeight).toBe("");
        expect(style.top).toBe("126px");
        // Too low for both.
        vi.stubGlobal("innerHeight", 300);
        place(140, 200);
        expect(style.getPropertyValue("--popover-room")).toBe("");
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    it("moves with the place it opened at", () => {
        const {anchor, popover} = setup("point");
        const top = Number.parseFloat(popover()!.style.top);
        anchor.getBoundingClientRect = () => rect(100, 70);
        window.dispatchEvent(new Event("scroll"));
        expect(Number.parseFloat(popover()!.style.top)).toBe(top - 30);
    });

    it.each(["element", "point"] as const)("closes once its %s scrolls out of view", (kind) => {
        const {anchor, popover, closes} = setup(kind);
        const scroller = document.createElement("div");
        scroller.getBoundingClientRect = () => rect(0, 0, 400, 400);
        document.body.append(scroller);
        scroller.append(anchor);
        // Another list's scroll does not matter.
        const other = document.createElement("div");
        other.getBoundingClientRect = () => rect(500, 500);
        document.body.append(other);
        other.dispatchEvent(new Event("scroll"));
        scroller.dispatchEvent(new Event("scroll"));
        flush();
        expect(popover()).not.toBeNull();
        anchor.getBoundingClientRect = () => rect(100, -200);
        scroller.dispatchEvent(new Event("scroll"));
        flush();
        expect(popover()).toBeNull();
        expect(closes).toEqual(["outside"]);
    });

    it("stays by its anchor when its content changes size", () => {
        let on_resize: (() => void) | undefined;
        class FakeResizeObserver {
            observe = vi.fn();
            disconnect = vi.fn();
            constructor(callback: () => void) {
                on_resize = callback;
            }
        }
        vi.stubGlobal("ResizeObserver", FakeResizeObserver);
        const {anchor, popover} = setup();
        const element = popover()!;
        const set_height = (height: number): void => {
            Object.defineProperty(element, "offsetHeight", {value: height, configurable: true});
            on_resize!();
        };
        // Near the bottom of jsdom's window, 768px high.
        anchor.getBoundingClientRect = () => rect(100, 700);
        set_height(300);
        expect(element.style.top).toBe("394px");
        set_height(100);
        expect(element.style.top).toBe("594px");
        vi.unstubAllGlobals();
    });

    it("stops listening once closed", () => {
        const {popover, closes, set_open} = setup();
        const remove = vi.spyOn(document, "removeEventListener");
        set_open(false);
        expect(popover()).toBeNull();
        expect(remove).toHaveBeenCalledWith("pointerdown", expect.any(Function), true);
        document.body.dispatchEvent(new PointerEvent("pointerdown", {bubbles: true}));
        expect(closes).toEqual([]);
    });
});
