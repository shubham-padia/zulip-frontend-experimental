import {flush} from "solid-js";
import {afterEach, expect, it, vi} from "vitest";

import {ResizeHandles} from "../../src/controls/resize_handles.tsx";
import type {RenderedApp} from "../fixtures/render_with_app.tsx";
import {render_with_app} from "../fixtures/render_with_app.tsx";

let rendered: RenderedApp | undefined;

afterEach(() => {
    rendered?.dispose();
    rendered = undefined;
});

it("resizes the box with its edge, with a grip where the pointer is", () => {
    let box: HTMLElement | undefined;
    rendered = render_with_app(() => (
        <div
            ref={(element) => {
                box = element;
            }}
            style={{"max-width": "500px"}}
        >
            <ResizeHandles box={() => box} />
        </div>
    ));
    flush();
    const grips = (name: string): (string | undefined)[] =>
        [...box!.querySelectorAll(`.${name}`)].map((handle) => handle.classList[1]);
    expect(grips("resize-edge-upright")).toEqual(["resize-handle-left", "resize-handle-right"]);
    // The corners have none.
    expect(grips("resize-edge-flat")).toEqual(["resize-handle-top", "resize-handle-bottom"]);
    box!.getBoundingClientRect = () => new DOMRect(100, 50, 400, 300);
    const edge = box!.querySelector<HTMLElement>(".resize-handle-right")!;
    edge.getBoundingClientRect = () => new DOMRect(490, 50, 10, 300);
    edge.setPointerCapture = vi.fn();
    const send = (type: string, clientX: number, clientY: number): void => {
        edge.dispatchEvent(new PointerEvent(type, {bubbles: true, clientX, clientY}));
    };

    send("pointermove", 495, 170);
    expect(edge.style.getPropertyValue("--resize-grip-x")).toBe("5px");
    expect(edge.style.getPropertyValue("--resize-grip-y")).toBe("120px");
    expect(box!.style.width).toBe("");

    send("pointerdown", 495, 170);
    send("pointermove", 515, 200);
    // It stays centered, so it grows at both sides.
    expect(box!.style.width).toBe("440px");
    expect(edge.style.getPropertyValue("--resize-grip-y")).toBe("150px");
    send("pointermove", 900, 200);
    expect(box!.style.width).toBe("500px");
    send("pointerup", 900, 200);
    send("pointermove", 495, 200);
    expect(box!.style.width).toBe("500px");
});
