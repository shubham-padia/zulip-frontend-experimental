import {render} from "@solidjs/web";
import {afterEach, expect, it, vi} from "vitest";

import {create_backdrop_click} from "../../src/layout/backdrop_click.ts";

let dispose: (() => void) | undefined;

afterEach(() => {
    dispose?.();
    dispose = undefined;
    document.body.replaceChildren();
});

function render_overlay(): {backdrop: HTMLElement; box: HTMLElement; close: () => void} {
    const close = vi.fn<() => void>();
    const root = document.createElement("div");
    document.body.append(root);
    dispose = render(
        () => (
            <div class="backdrop" {...create_backdrop_click(close)}>
                <div class="box">Text</div>
            </div>
        ),
        root,
    );
    return {
        backdrop: root.querySelector<HTMLElement>(".backdrop")!,
        box: root.querySelector<HTMLElement>(".box")!,
        close,
    };
}

// The click of a mouse press goes to the element around both ends.
function press(from: Element, to: Element, clicked: Element): void {
    from.dispatchEvent(new PointerEvent("pointerdown", {bubbles: true}));
    to.dispatchEvent(new PointerEvent("pointerup", {bubbles: true}));
    clicked.dispatchEvent(new MouseEvent("click", {bubbles: true}));
}

it("closes on a click on the backdrop only", () => {
    const {backdrop, box, close} = render_overlay();
    press(box, box, box);
    expect(close).not.toHaveBeenCalled();
    press(backdrop, backdrop, backdrop);
    expect(close).toHaveBeenCalledOnce();
});

it("stays open when selecting text ends or starts on the backdrop", () => {
    const {backdrop, box, close} = render_overlay();
    press(box, backdrop, backdrop);
    press(backdrop, box, backdrop);
    expect(close).not.toHaveBeenCalled();
    press(backdrop, backdrop, backdrop);
    expect(close).toHaveBeenCalledOnce();
});
