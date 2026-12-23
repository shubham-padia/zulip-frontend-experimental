import {render} from "@solidjs/web";
import {flush} from "solid-js";
import {afterEach, expect, it} from "vitest";

import {ToastRegion, keep_toasts_above} from "../../src/controls/toast.tsx";

let dispose: (() => void) | undefined;

afterEach(() => {
    dispose?.();
    dispose = undefined;
    document.body.replaceChildren();
});

it("stacks the toasts of all regions, each region announced by itself", () => {
    dispose = render(
        () => (
            <>
                <ToastRegion>
                    <div class="toast">First</div>
                </ToastRegion>
                <ToastRegion>
                    <div class="toast">Second</div>
                </ToastRegion>
            </>
        ),
        document.body,
    );
    flush();
    const stacks = document.querySelectorAll("body > .toast-stack");
    expect(stacks).toHaveLength(1);
    const regions = [...stacks[0]!.querySelectorAll("[role=status]")];
    expect(regions.map((region) => region.textContent)).toEqual(["First", "Second"]);
});

it("keeps toasts above an element while asked to", () => {
    const box = document.createElement("div");
    document.body.append(box);
    box.getBoundingClientRect = () => new DOMRect(0, window.innerHeight - 160, 600, 160);
    const stop = keep_toasts_above(box);
    const stack = document.querySelector<HTMLElement>("body > .toast-stack")!;
    expect(stack.style.getPropertyValue("--height-below-toasts")).toBe("160px");
    stop();
    expect(stack.style.getPropertyValue("--height-below-toasts")).toBe("");
});
