import {render} from "@solidjs/web";
import {flush} from "solid-js";
import {afterEach, expect, it} from "vitest";

import {ToastRegion} from "../../src/controls/toast.tsx";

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
