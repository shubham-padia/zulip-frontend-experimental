import {render} from "@solidjs/web";
import {Show, createSignal, flush} from "solid-js";
import {afterEach, expect, it, vi} from "vitest";

import type {ToastKind} from "../../src/controls/toast.tsx";
import {Toast, ToastRegion} from "../../src/controls/toast.tsx";
import {stub_dialog_api} from "../fixtures/dialog.ts";
import {mark_keyboard_used} from "../fixtures/keyboard.ts";
import {is_popover_open, stub_popover_api} from "../fixtures/popover.ts";

let dispose: (() => void) | undefined;

afterEach(() => {
    dispose?.();
    dispose = undefined;
    document.documentElement.classList.remove("keyboard-used");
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
});

it("leads a Tab to the newest toast's own button before the older ones", () => {
    mark_keyboard_used();
    dispose = render(
        () => (
            <ToastRegion>
                <Toast>First</Toast>
                <Toast actions={<button class="toast-action">Undo</button>}>Second</Toast>
            </ToastRegion>
        ),
        document.body,
    );
    flush();
    press("Tab");
    expect(document.activeElement?.textContent).toBe("Undo");
    press("Tab");
    expect(document.activeElement?.textContent).toBe("+1");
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
    const frames: FrameRequestCallback[] = [];
    vi.spyOn(window, "requestAnimationFrame").mockImplementation((run) => {
        frames.push(run);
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

    // Over the title, and in the window, where the box leaves no room.
    vi.spyOn(stack, "offsetHeight", "get").mockReturnValue(52);
    box_at(box, new DOMRect(200, 20, 600, window.innerHeight - 30));
    window.dispatchEvent(new Event("resize"));
    frames.pop()!(0);
    expect(stack.style.getPropertyValue("--height-below-toasts")).toBe(
        `${window.innerHeight - 60}px`,
    );

    // In a view without a box.
    box.remove();
    window.dispatchEvent(new Event("hashchange"));
    frames.pop()!(0);
    expect(stack.style.getPropertyValue("--height-below-toasts")).toBe("10px");

    dispose();
    dispose = undefined;
    flush();
    expect(page.style.getPropertyValue("--height-of-toasts")).toBe("");
});

// Lets the page's observers run.
async function next_task(): Promise<void> {
    await new Promise((resolve) => {
        setTimeout(resolve, 0);
    });
}

it("stays above the buttons of what covers the message box, or at its end", async () => {
    stub_popover_api();
    stub_dialog_api();
    document.body.innerHTML = `
        <div class="app-main-column"></div>
        <div id="root"></div>
        <dialog>
            <div class="dialog-footer"></div>
            <div class="create-channel-actions"></div>
        </dialog>
        <dialog class="search-window"></dialog>
        <div id="settings"></div>`;
    const place_of = (selector: string, rect: DOMRect): Element => {
        const element = document.querySelector(selector)!;
        box_at(element, rect);
        return element;
    };
    const bottom = window.innerHeight;
    place_of(".app-main-column", new DOMRect(200, 40, 600, bottom - 50));
    const dialog = document.querySelector("dialog")!;
    box_at(dialog, new DOMRect(300, 100, 400, 500));
    const footer = place_of(".dialog-footer", new DOMRect(300, 540, 400, 60));
    // A form that isn't shown.
    place_of(".create-channel-actions", new DOMRect());
    const settings = place_of("#settings", new DOMRect(100, 50, 800, 600));
    vi.spyOn(window, "requestAnimationFrame").mockImplementation((run) => {
        queueMicrotask(() => {
            run(0);
        });
        return 1;
    });
    dispose = render(
        () => (
            <ToastRegion>
                <Toast>Copied!</Toast>
            </ToastRegion>
        ),
        document.querySelector("#root")!,
    );
    flush();
    const {style} = document.querySelector<HTMLElement>(".toast-stack")!;
    expect(style.left).toBe("200px");
    expect(style.bottom).toBe("");

    dialog.showModal();
    await next_task();
    expect(style.left).toBe("300px");
    expect(style.right).toBe(`${window.innerWidth - 700}px`);
    expect(style.bottom).toBe(`${bottom - 540 + 8}px`);
    // The buttons are scrolled out of view, or go.
    box_at(footer, new DOMRect(300, 620, 400, 60));
    window.dispatchEvent(new Event("resize"));
    await next_task();
    expect(style.bottom).toBe(`${bottom - 600 + 16}px`);
    box_at(footer, new DOMRect(300, 500, 400, 60));
    window.dispatchEvent(new Event("resize"));
    await next_task();
    expect(style.bottom).toBe(`${bottom - 500 + 8}px`);
    footer.remove();
    await next_task();
    expect(style.bottom).toBe(`${bottom - 600 + 16}px`);
    dialog.close();
    await next_task();
    expect(style.left).toBe("200px");
    expect(style.bottom).toBe("");

    // The search leaves the end of the view free.
    const search = document.querySelector<HTMLDialogElement>(".search-window")!;
    search.showModal();
    await next_task();
    expect(style.bottom).toBe("");
    search.close();

    // The settings are no dialog element.
    settings.setAttribute("aria-modal", "true");
    window.dispatchEvent(new Event("hashchange"));
    await next_task();
    expect(style.left).toBe("100px");
    expect(style.bottom).toBe(`${bottom - 650 + 16}px`);
});

it("stays over what opens, and in an open dialog", async () => {
    stub_popover_api();
    stub_dialog_api();
    document.body.innerHTML =
        '<div id="root"></div><dialog><button>Close</button></dialog><div id="menu" popover="manual"></div><div id="tip" role="tooltip" popover="manual"></div>';
    dispose = render(
        () => (
            <ToastRegion>
                <Toast>Copied!</Toast>
            </ToastRegion>
        ),
        document.querySelector("#root")!,
    );
    flush();
    const stack = document.querySelector<HTMLElement>(".toast-stack")!;
    expect(is_popover_open(stack)).toBe(true);
    // The last to show is on top.
    const show = vi.spyOn(stack, "showPopover");
    document.querySelector<HTMLElement>("#menu")!.showPopover();
    expect(show).toHaveBeenCalledTimes(1);
    document.querySelector<HTMLElement>("#menu")!.hidePopover();
    document.querySelector<HTMLElement>("#tip")!.showPopover();
    expect(show).toHaveBeenCalledTimes(1);

    const dialog = document.querySelector("dialog")!;
    dialog.showModal();
    await next_task();
    expect(show).toHaveBeenCalledTimes(2);
    expect(dialog.contains(stack)).toBe(true);
    dialog.close();
    await next_task();
    expect(stack.parentElement).toBe(document.body);

    // The dialog goes away with the toasts in it.
    dialog.showModal();
    await next_task();
    dialog.remove();
    await next_task();
    expect(stack.parentElement).toBe(document.body);

    // The last toast goes while a dialog is open.
    document.body.append(dialog);
    dialog.close();
    dialog.showModal();
    await next_task();
    expect(dialog.contains(stack)).toBe(true);
    dispose();
    dispose = undefined;
    flush();
    expect(stack.parentElement).toBe(document.body);
    expect(is_popover_open(stack)).toBe(false);
});

function press(key: string, options: KeyboardEventInit = {}): KeyboardEvent {
    const event = new KeyboardEvent("keydown", {key, bubbles: true, cancelable: true, ...options});
    document.activeElement!.dispatchEvent(event);
    return event;
}

it("has its buttons one Tab away after a key, and leads back from them", async () => {
    const [undoes, set_undoes] = createSignal(false);
    document.body.innerHTML = '<div id="root"></div><button id="before"></button><textarea />';
    dispose = render(
        () => (
            <ToastRegion>
                <Show when={undoes()}>
                    <Toast
                        actions={
                            <>
                                <button class="toast-action">Undo</button>
                                <button class="toast-action">Close</button>
                            </>
                        }
                    >
                        Muted
                    </Toast>
                </Show>
            </ToastRegion>
        ),
        document.querySelector("#root")!,
    );
    function open(): void {
        set_undoes(false);
        flush();
        set_undoes(true);
        flush();
    }
    const focused = (): string | undefined => document.activeElement?.textContent;
    const before = document.querySelector<HTMLElement>("#before")!;

    // After a press of the mouse, Tab stays what it is.
    before.focus();
    open();
    expect(press("Tab").defaultPrevented).toBe(false);

    mark_keyboard_used();
    open();
    document.querySelector("textarea")!.focus();
    expect(press("Tab").defaultPrevented).toBe(false);
    before.focus();
    expect(press("Tab", {shiftKey: true}).defaultPrevented).toBe(false);
    expect(press("Tab").defaultPrevented).toBe(true);
    expect(focused()).toBe("Undo");
    press("Tab");
    expect(focused()).toBe("Close");
    expect(press("Enter").defaultPrevented).toBe(false);
    press("Tab");
    expect(document.activeElement).toBe(before);
    // Only once.
    expect(press("Tab").defaultPrevented).toBe(false);

    open();
    press("Tab");
    press("Escape");
    expect(document.activeElement).toBe(before);

    // Undo takes the toast away.
    open();
    press("Tab");
    set_undoes(false);
    flush();
    await next_task();
    expect(document.activeElement).toBe(before);

    // From nowhere, it leads back there.
    before.blur();
    open();
    press("Tab");
    press("Escape");
    expect(document.activeElement).toBe(document.body);

    // A press of its button leaves the focus where it is.
    document.querySelector("textarea")!.focus();
    open();
    const undo = document.querySelector(".toast-action")!;
    for (const [target, is_prevented] of [
        [undo, true],
        [document.querySelector(".toast-text")!, false],
    ] as const) {
        const mousedown = new MouseEvent("mousedown", {bubbles: true, cancelable: true});
        target.dispatchEvent(mousedown);
        expect(mousedown.defaultPrevented).toBe(is_prevented);
    }
    // And the focus that a key took there still goes back.
    before.focus();
    press("Tab");
    undo.dispatchEvent(new PointerEvent("pointerdown", {bubbles: true}));
    set_undoes(false);
    flush();
    await next_task();
    expect(document.activeElement).toBe(before);

    // The user has gone elsewhere.
    before.focus();
    open();
    press("Tab");
    document.body.dispatchEvent(new PointerEvent("pointerdown", {bubbles: true}));
    set_undoes(false);
    flush();
    await next_task();
    expect(document.activeElement).toBe(document.body);
});
