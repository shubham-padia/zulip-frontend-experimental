import {flush} from "solid-js";
import {afterEach, beforeEach, describe, expect, it, vi} from "vitest";

import {SidebarResizeEdge} from "../../src/layout/sidebar_resize_edge.tsx";
import type {SidebarWidth} from "../../src/layout/sidebar_width.ts";
import {create_sidebar_width} from "../../src/layout/sidebar_width.ts";
import {
    load_left_sidebar_width,
    save_left_sidebar_width,
} from "../../src/storage/sidebar_storage.ts";
import type {RenderedApp} from "../fixtures/render_with_app.tsx";
import {render_with_app} from "../fixtures/render_with_app.tsx";

// Half as large again as at the default font size.
const SCALE = 1.5;

let rendered: RenderedApp | undefined;
let width: SidebarWidth;
let edge: HTMLElement;

beforeEach(() => {
    // jsdom has no pointer capture.
    HTMLElement.prototype.setPointerCapture = () => undefined;
    vi.stubGlobal("innerWidth", 1920);
});

afterEach(() => {
    vi.unstubAllGlobals();
    rendered?.dispose();
    rendered = undefined;
    localStorage.clear();
    document.documentElement.dir = "";
});

function render_edge(): void {
    rendered = render_with_app(() => {
        width = create_sidebar_width();
        return <SidebarResizeEdge width={width} scale={SCALE} sidebar_id="sidebar" />;
    });
    edge = rendered.container.querySelector<HTMLElement>("[role='separator']")!;
}

function pointer(type: string, x: number, button = 0): void {
    edge.dispatchEvent(
        new PointerEvent(type, {clientX: x, button, bubbles: true, cancelable: true}),
    );
    flush();
}

function drag(from: number, to: number): void {
    pointer("pointerdown", from);
    pointer("pointermove", to);
    pointer("pointerup", to);
}

function press(key: string, modifiers: KeyboardEventInit = {}): void {
    edge.dispatchEvent(new KeyboardEvent("keydown", {key, bubbles: true, ...modifiers}));
    flush();
}

describe("SidebarResizeEdge", () => {
    it("follows the pointer, and remembers the width once it is let go", () => {
        render_edge();
        expect(width.css()).toBeUndefined();
        pointer("pointerdown", 402);
        pointer("pointermove", 450);
        expect(width.chosen()).toBe(300);
        expect(width.css()).toBe("min(calc(var(--scaled-px) * 300), 45vw)");
        expect(edge.getAttribute("aria-valuenow")).toBe("300");
        expect(load_left_sidebar_width()).toBeUndefined();
        // Back to where it was, too.
        pointer("pointermove", 402);
        pointer("pointerup", 402);
        expect(load_left_sidebar_width()).toBe(268);

        // The pointer passes over it.
        pointer("pointermove", 600);
        expect(width.chosen()).toBe(268);
    });

    it("has a smallest and a largest width", () => {
        render_edge();
        drag(402, 0);
        expect(width.chosen()).toBe(200);
        drag(300, 5000);
        expect(width.chosen()).toBe(480);
    });

    it("keeps the default after a press, and with another button", () => {
        render_edge();
        drag(402, 402);
        pointer("pointerdown", 402, 2);
        pointer("pointermove", 500);
        expect(width.chosen()).toBeUndefined();
        expect(load_left_sidebar_width()).toBeUndefined();
    });

    it("moves the other way on a right-to-left page", () => {
        document.documentElement.dir = "rtl";
        render_edge();
        drag(600, 552);
        expect(width.chosen()).toBe(300);
        press("ArrowLeft");
        expect(width.chosen()).toBe(310);
    });

    it("moves with the keys", () => {
        render_edge();
        press("ArrowRight");
        press("ArrowRight");
        press("ArrowLeft");
        expect(load_left_sidebar_width()).toBe(278);
        press("ArrowRight", {ctrlKey: true});
        press("a");
        expect(width.chosen()).toBe(278);
        press("End");
        expect(width.chosen()).toBe(480);
        press("Home");
        expect(width.chosen()).toBe(200);
    });

    it("starts with the remembered width, and forgets it on a double click", () => {
        save_left_sidebar_width(9000);
        render_edge();
        expect(width.chosen()).toBe(480);
        edge.dispatchEvent(new MouseEvent("dblclick", {bubbles: true}));
        flush();
        expect(width.chosen()).toBeUndefined();
        expect(edge.getAttribute("aria-valuenow")).toBe("268");
        expect(load_left_sidebar_width()).toBeUndefined();
    });

    it("keeps a wider choice in a small window, unless it gets narrower there", () => {
        save_left_sidebar_width(400);
        render_edge();
        // 45% of it, at half as large a size again.
        vi.stubGlobal("innerWidth", 1000);
        edge.focus();
        flush();
        expect(edge.getAttribute("aria-valuenow")).toBe("300");
        expect(edge.getAttribute("aria-valuemax")).toBe("300");
        press("ArrowRight");
        drag(450, 480);
        expect(load_left_sidebar_width()).toBe(400);
        press("ArrowLeft");
        expect(load_left_sidebar_width()).toBe(290);
        press("End");
        expect(load_left_sidebar_width()).toBe(300);
    });

    it("starts from what the default is with large text in a small window", () => {
        vi.stubGlobal("innerWidth", 1000);
        render_edge();
        // A third of the window.
        expect(edge.getAttribute("aria-valuenow")).toBe("222");
        press("ArrowRight");
        expect(load_left_sidebar_width()).toBe(232);
    });

    it("keeps Enter from going to the message box", () => {
        render_edge();
        const on_keydown = vi.fn();
        document.addEventListener("keydown", on_keydown);
        press("Enter");
        expect(on_keydown).not.toHaveBeenCalled();
        press("a");
        expect(on_keydown).toHaveBeenCalledOnce();
        document.removeEventListener("keydown", on_keydown);
    });
});
