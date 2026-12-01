import {render} from "@solidjs/web";
import {createSignal, flush} from "solid-js";
import {afterEach, describe, expect, it} from "vitest";

import {EnterSendsMenu} from "../../src/compose/compose_send_menu.tsx";

let cleanup: (() => void) | undefined;

afterEach(() => {
    cleanup?.();
    cleanup = undefined;
    document.body.replaceChildren();
});

function mount(options: {enter_sends: boolean; is_mac?: boolean}): {
    container: HTMLElement;
    changes: boolean[];
    button: HTMLButtonElement;
    items: () => HTMLElement[];
} {
    const [enter_sends, set_enter_sends] = createSignal(options.enter_sends);
    const changes: boolean[] = [];
    const container = document.createElement("div");
    document.body.append(container);
    cleanup = render(
        () => (
            <EnterSendsMenu
                enter_sends={enter_sends()}
                is_mac={options.is_mac ?? false}
                on_change={(value) => {
                    changes.push(value);
                    set_enter_sends(value);
                }}
            />
        ),
        container,
    );
    flush();
    return {
        container,
        changes,
        button: container.querySelector<HTMLButtonElement>(".compose-send-hint")!,
        items: () => [...container.querySelectorAll<HTMLElement>('[role="menuitemradio"]')],
    };
}

function press_key(target: EventTarget, key: string): KeyboardEvent {
    const event = new KeyboardEvent("keydown", {key, bubbles: true, cancelable: true});
    target.dispatchEvent(event);
    flush();
    return event;
}

function click(element: HTMLElement): void {
    element.click();
    flush();
}

describe("EnterSendsMenu", () => {
    it("names the key that sends", () => {
        expect(mount({enter_sends: true}).button.textContent).toBe("Enter to send");
        cleanup?.();
        expect(mount({enter_sends: false}).button.textContent).toBe("Ctrl+Enter to send");
        cleanup?.();
        expect(mount({enter_sends: false, is_mac: true}).button.textContent).toBe(
            "Cmd+Enter to send",
        );
    });

    it("switches the setting from its menu", () => {
        const {button, items, changes} = mount({enter_sends: false});
        click(button);
        expect(button.getAttribute("aria-expanded")).toBe("true");
        expect(items().map((item) => item.textContent)).toEqual([
            "Press Enter to sendPress Ctrl+Enter to add a new line",
            "Press Ctrl+Enter to sendPress Enter to add a new line",
        ]);
        expect(items().map((item) => item.getAttribute("aria-checked"))).toEqual(["false", "true"]);
        expect(document.activeElement).toBe(items()[1]);
        click(items()[0]!);
        expect(changes).toEqual([true]);
        expect(items()).toEqual([]);
        expect(button.textContent).toBe("Enter to send");
    });

    it("works from the keyboard", () => {
        const {button, items, changes} = mount({enter_sends: true});
        click(button);
        expect(document.activeElement).toBe(items()[0]);
        press_key(items()[0]!, "ArrowDown");
        expect(document.activeElement).toBe(items()[1]);
        press_key(items()[1]!, "ArrowDown");
        expect(document.activeElement).toBe(items()[0]);
        press_key(items()[0]!, "ArrowUp");
        expect(document.activeElement).toBe(items()[1]);
        expect(press_key(items()[1]!, "a").defaultPrevented).toBe(false);
        press_key(items()[1]!, " ");
        expect(changes).toEqual([false]);
    });

    it("does not report choosing the current setting", () => {
        const {button, items, changes} = mount({enter_sends: true});
        click(button);
        press_key(items()[0]!, "Enter");
        expect(changes).toEqual([]);
        expect(items()).toEqual([]);
    });

    it("closes on Esc without letting the key through", () => {
        const {button, items} = mount({enter_sends: true});
        let reached_window = false;
        const on_keydown = (): void => {
            reached_window = true;
        };
        window.addEventListener("keydown", on_keydown);
        click(button);
        press_key(items()[0]!, "Escape");
        window.removeEventListener("keydown", on_keydown);
        expect(reached_window).toBe(false);
        expect(items()).toEqual([]);
        expect(document.activeElement).toBe(button);
    });

    it("closes on Tab, a second click, or a click outside", () => {
        const {button, items} = mount({enter_sends: true});
        click(button);
        press_key(items()[0]!, "Tab");
        expect(items()).toEqual([]);
        click(button);
        click(button);
        expect(items()).toEqual([]);
        click(button);
        items()[0]!.dispatchEvent(new PointerEvent("pointerdown", {bubbles: true}));
        flush();
        expect(items()).toHaveLength(2);
        document.body.dispatchEvent(new PointerEvent("pointerdown", {bubbles: true}));
        flush();
        expect(items()).toEqual([]);
    });
});
