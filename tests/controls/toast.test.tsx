import {render} from "@solidjs/web";
import {Show, createSignal, flush} from "solid-js";
import {afterEach, expect, it, vi} from "vitest";

import type {ToastKind} from "../../src/controls/toast.tsx";
import {Toast, ToastRegion} from "../../src/controls/toast.tsx";
import {mark_keyboard_used} from "../fixtures/keyboard.ts";

let dispose: (() => void) | undefined;

afterEach(() => {
    dispose?.();
    dispose = undefined;
    document.body.replaceChildren();
    vi.restoreAllMocks();
});

function box_at(element: Element, rect: DOMRect): void {
    element.getBoundingClientRect = () => rect;
}

function toasts(): HTMLElement[] {
    return [...document.querySelectorAll<HTMLElement>(".toast")];
}

function shown(): string[] {
    return toasts()
        .filter((toast) => !toast.classList.contains("toast-waiting"))
        .map((toast) => toast.querySelector(".toast-text")!.textContent);
}

it("shows the newest toast, and the others once asked to", () => {
    const [has_second, set_has_second] = createSignal(false);
    const [has_third, set_has_third] = createSignal(false);
    dispose = render(
        () => (
            <>
                {/* The newest one's region may be the first. */}
                <ToastRegion>
                    <Show when={has_third()}>
                        <Toast>Third</Toast>
                    </Show>
                </ToastRegion>
                <ToastRegion>
                    <Toast kind="done">First</Toast>
                </ToastRegion>
                <ToastRegion>
                    <Show when={has_second()}>
                        <Toast kind="failed">Second</Toast>
                    </Show>
                </ToastRegion>
            </>
        ),
        document.body,
    );
    flush();
    expect(document.querySelectorAll("body > .toast-stack")).toHaveLength(1);
    expect(shown()).toEqual(["First"]);
    expect(document.querySelector(".toast-more")).toBeNull();

    set_has_second(true);
    flush();
    expect(shown()).toEqual(["Second"]);
    set_has_third(true);
    flush();
    expect(shown()).toEqual(["Third"]);
    const more = document.querySelector<HTMLElement>(".toast-more")!;
    expect(more.textContent).toBe("+2");
    expect(more.getAttribute("aria-label")).toBe("Show 2 more");

    more.click();
    flush();
    expect(shown()).toEqual(["Third", "First", "Second"]);
    expect(document.querySelector(".toast-more")).toBeNull();

    // With one left, the next one hides it again.
    set_has_second(false);
    set_has_third(false);
    flush();
    expect(shown()).toEqual(["First"]);
    set_has_third(true);
    flush();
    expect(shown()).toEqual(["Third"]);
});

it("moves the focus of the keyboard to the toasts that it opens", () => {
    mark_keyboard_used();
    dispose = render(
        () => (
            <ToastRegion>
                <Toast actions={<button class="toast-action">Undo</button>}>First</Toast>
                <Toast>Second</Toast>
            </ToastRegion>
        ),
        document.body,
    );
    flush();
    document.querySelector<HTMLElement>(".toast-more")!.click();
    expect(document.activeElement?.textContent).toBe("Undo");
    document.documentElement.classList.remove("keyboard-used");
});

it("shows whether it worked, or still runs", () => {
    const [kind, set_kind] = createSignal<ToastKind>("in_progress");
    dispose = render(() => <Toast kind={kind()}>Working…</Toast>, document.body);
    flush();
    expect(document.querySelector(".toast-spinner")).not.toBeNull();
    set_kind("done");
    flush();
    expect(document.querySelector(".toast-spinner")).toBeNull();
    expect(document.querySelector(".toast-icon-done")).not.toBeNull();
});

it("stays above the message box, or else at the end of the view", () => {
    document.body.innerHTML =
        '<div class="app-main-column"><div class="compose-area"></div></div><div id="root"></div>';
    const [column, box] = [
        document.querySelector(".app-main-column")!,
        document.querySelector(".compose-area")!,
    ];
    box_at(column, new DOMRect(200, 40, 600, window.innerHeight - 50));
    box_at(box, new DOMRect(200, window.innerHeight - 160, 600, 150));
    vi.spyOn(window, "requestAnimationFrame").mockImplementation((run) => {
        run(0);
        return 1;
    });
    const page = document.documentElement;
    dispose = render(
        () => (
            <ToastRegion>
                <Toast>Copied!</Toast>
            </ToastRegion>
        ),
        document.querySelector("#root")!,
    );
    flush();
    const stack = document.querySelector<HTMLElement>("body > .toast-stack")!;
    expect(stack.style.getPropertyValue("--height-below-toasts")).toBe("160px");
    expect(stack.style.left).toBe("200px");
    expect(stack.style.right).toBe(`${window.innerWidth - 800}px`);
    // jsdom has no layout, so the height is 0.
    expect(page.style.getPropertyValue("--height-of-toasts")).toBe("0px");

    // In a view without a box.
    box.remove();
    window.dispatchEvent(new Event("hashchange"));
    expect(stack.style.getPropertyValue("--height-below-toasts")).toBe("10px");

    dispose();
    dispose = undefined;
    flush();
    expect(page.style.getPropertyValue("--height-of-toasts")).toBe("");
});
