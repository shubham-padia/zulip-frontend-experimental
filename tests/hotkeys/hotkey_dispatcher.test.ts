// @vitest-environment jsdom

import {afterEach, describe, expect, it, vi} from "vitest";

import {
    create_hotkey_dispatcher,
    hotkey_priority,
    is_typing_target,
    register_hotkeys,
} from "../../src/hotkeys/hotkey_dispatcher.ts";
import {let_hotkeys_through} from "../../src/hotkeys/menu_hotkeys.ts";

let listeners = new AbortController();

afterEach(() => {
    vi.restoreAllMocks();
    listeners.abort();
    listeners = new AbortController();
    document.body.replaceChildren();
});

function press(key: string, options: KeyboardEventInit & {target?: Element} = {}): KeyboardEvent {
    const {target = document.body, ...init} = options;
    const code = /^[a-z]$/i.test(key) ? `Key${key.toUpperCase()}` : key;
    const event = new KeyboardEvent("keydown", {
        key,
        code,
        bubbles: true,
        cancelable: true,
        ...init,
    });
    target.dispatchEvent(event);
    return event;
}

function make_dispatcher(): ReturnType<typeof create_hotkey_dispatcher> {
    const dispatcher = create_hotkey_dispatcher({is_mac: () => false});
    document.addEventListener(
        "keydown",
        (event) => {
            dispatcher.handle_keydown(event);
        },
        {signal: listeners.signal},
    );
    return dispatcher;
}

describe("is_typing_target", () => {
    it("is true for text fields, and false for buttons and the page", () => {
        const text = document.createElement("input");
        const checkbox = document.createElement("input");
        checkbox.type = "checkbox";
        const editable = document.createElement("div");
        editable.contentEditable = "true";
        // jsdom does not compute isContentEditable.
        Object.defineProperty(editable, "isContentEditable", {value: true});
        expect(is_typing_target(text)).toBe(true);
        expect(is_typing_target(document.createElement("textarea"))).toBe(true);
        expect(is_typing_target(document.createElement("select"))).toBe(true);
        expect(is_typing_target(editable)).toBe(true);
        expect(is_typing_target(checkbox)).toBe(false);
        expect(is_typing_target(document.createElement("button"))).toBe(false);
        expect(is_typing_target(document.body)).toBe(false);
        expect(is_typing_target(null)).toBe(false);
    });
});

describe("create_hotkey_dispatcher", () => {
    it("gives a key to handlers in priority order until one handles it", () => {
        const dispatcher = create_hotkey_dispatcher({is_mac: () => false});
        const calls: string[] = [];
        dispatcher.register({
            keys: ["Escape"],
            priority: hotkey_priority.fallback,
            run() {
                calls.push("fallback");
                return true;
            },
        });
        dispatcher.register({
            keys: ["Escape"],
            priority: hotkey_priority.overlay,
            run() {
                calls.push("overlay");
                return false;
            },
        });
        dispatcher.register({
            keys: ["Escape"],
            priority: hotkey_priority.compose,
            run() {
                calls.push("compose");
                return true;
            },
        });
        const event = new KeyboardEvent("keydown", {key: "Escape", cancelable: true});
        Object.defineProperty(event, "target", {value: document.body});
        expect(dispatcher.handle_keydown(event)).toBe(true);
        expect(calls).toEqual(["overlay", "compose"]);
        expect(event.defaultPrevented).toBe(true);
    });

    it("passes the key name, and leaves unhandled keys to the browser", () => {
        const dispatcher = make_dispatcher();
        const run = vi.fn(() => false);
        dispatcher.register({keys: ["Shift+R", "?"], priority: hotkey_priority.app, run});
        expect(press("R", {shiftKey: true}).defaultPrevented).toBe(false);
        expect(run).toHaveBeenCalledWith("Shift+R", expect.any(KeyboardEvent));
        press("?", {shiftKey: true, code: "Slash"});
        expect(run).toHaveBeenLastCalledWith("?", expect.any(KeyboardEvent));
        press("r");
        expect(run).toHaveBeenCalledTimes(2);
    });

    it("gives Ctrl+[ to the handlers of Esc, by its own name", () => {
        const dispatcher = make_dispatcher();
        const run = vi.fn(() => true);
        dispatcher.register({keys: ["Escape"], priority: hotkey_priority.app, run});
        expect(press("[", {ctrlKey: true, code: "BracketLeft"}).defaultPrevented).toBe(true);
        expect(run).toHaveBeenCalledWith("Ctrl+[", expect.any(KeyboardEvent));
        press("Escape");
        expect(run).toHaveBeenLastCalledWith("Escape", expect.any(KeyboardEvent));
        // Ctrl+[ is no other key's name.
        const bracket = vi.fn(() => true);
        dispatcher.register({keys: ["["], priority: hotkey_priority.overlay, run: bracket});
        press("[", {ctrlKey: true, code: "BracketLeft"});
        expect(bracket).not.toHaveBeenCalled();
    });

    it.each(["ArrowDown", "ArrowLeft", "ArrowRight", "ArrowUp", "Enter"])(
        "takes %s with Shift for the same key",
        (key) => {
            const dispatcher = make_dispatcher();
            const run = vi.fn(() => true);
            dispatcher.register({keys: [key], priority: hotkey_priority.app, run});
            expect(press(key, {shiftKey: true}).defaultPrevented).toBe(true);
            expect(run).toHaveBeenCalledExactlyOnceWith(key, expect.any(KeyboardEvent));
        },
    );

    it("keeps letters for text fields, unless the handler wants them", () => {
        const dispatcher = make_dispatcher();
        const input = document.createElement("input");
        document.body.append(input);
        input.focus();
        const letter = vi.fn(() => true);
        const escape = vi.fn(() => true);
        dispatcher.register({keys: ["J"], priority: hotkey_priority.feed, run: letter});
        dispatcher.register({
            keys: ["Escape"],
            priority: hotkey_priority.fallback,
            while_typing: true,
            run: escape,
        });
        expect(press("j", {target: input}).defaultPrevented).toBe(false);
        expect(letter).not.toHaveBeenCalled();
        expect(press("Escape", {target: input}).defaultPrevented).toBe(true);
        expect(escape).toHaveBeenCalledOnce();
    });

    it("asks again for each handler whether focus is in a text field", () => {
        const dispatcher = make_dispatcher();
        const textarea = document.createElement("textarea");
        document.body.append(textarea);
        textarea.focus();
        const order: string[] = [];
        dispatcher.register({
            keys: ["ArrowDown"],
            priority: hotkey_priority.compose,
            while_typing: true,
            run() {
                order.push("compose");
                textarea.blur();
                return false;
            },
        });
        dispatcher.register({
            keys: ["ArrowDown"],
            priority: hotkey_priority.feed,
            run() {
                order.push("feed");
                return true;
            },
        });
        press("ArrowDown", {target: textarea});
        expect(order).toEqual(["compose", "feed"]);
    });

    it("leaves keys to menus, dialogs and the IME, and to handlers that took them", () => {
        const dispatcher = make_dispatcher();
        const run = vi.fn(() => true);
        dispatcher.register({keys: ["J", "Escape"], priority: hotkey_priority.app, run});
        const menu = document.createElement("div");
        menu.setAttribute("role", "menu");
        const item = document.createElement("button");
        menu.append(item);
        document.body.append(menu);
        press("j", {target: item});
        press("Escape", {target: item});
        press("j", {isComposing: true});
        const prevented = new KeyboardEvent("keydown", {key: "j", code: "KeyJ", cancelable: true});
        prevented.preventDefault();
        document.body.dispatchEvent(prevented);
        expect(run).not.toHaveBeenCalled();
        // Keys that are never shortcuts.
        press("k", {metaKey: true});
        expect(run).not.toHaveBeenCalled();
        press("j");
        expect(run).toHaveBeenCalledOnce();
    });

    it("runs the page's shortcuts from an open menu, and closes it", () => {
        const dispatcher = make_dispatcher();
        const popover = document.createElement("div");
        popover.className = "open-popover";
        const item = document.createElement("button");
        popover.append(item);
        document.body.append(popover);
        // jsdom does not know the selector of open popovers.
        const query = (selector: string): NodeListOf<Element> =>
            document.body.querySelectorAll(selector);
        vi.spyOn(document, "querySelectorAll").mockImplementation((selector: string) =>
            selector.startsWith(":popover-open") ? query(".open-popover") : query(selector),
        );
        const close = vi.fn();
        const end = let_hotkeys_through(popover, close);
        let focused: Element | null = null;
        const run = vi.fn((key: string) => {
            focused = document.activeElement;
            return key !== "B";
        });
        dispatcher.register({
            keys: ["E", "B", "J", "Enter", "Escape", "Shift+V"],
            keeps_menus: (key) => key === "Shift+V",
            priority: hotkey_priority.app,
            run,
        });

        // Keys of the menu's own.
        item.focus();
        press("j", {target: item});
        press("Enter", {target: item});
        press("[", {target: item, ctrlKey: true});
        expect(run).not.toHaveBeenCalled();

        // Nothing to do, so the menu stays as it is.
        expect(press("b", {target: item}).defaultPrevented).toBe(false);
        expect(document.activeElement).toBe(item);
        expect(close).not.toHaveBeenCalled();

        expect(press("e", {target: item}).defaultPrevented).toBe(true);
        expect(focused).toBe(document.body);
        // The focus goes back to where the menu opened from.
        expect(close).toHaveBeenCalledExactlyOnceWith(false);
        press("V", {target: item, shiftKey: true, code: "KeyV"});
        expect(run).toHaveBeenLastCalledWith("Shift+V", expect.anything());
        expect(close).toHaveBeenCalledOnce();

        // Another view takes the focus, but not an overlay, which gives
        // it back.
        for (const [hash, opened_view] of [
            ["#recent", true],
            ["#settings/profile", false],
        ] as const) {
            close.mockClear();
            run.mockImplementationOnce(() => {
                window.location.hash = hash;
                return true;
            });
            press("e", {target: item});
            expect(close).toHaveBeenCalledExactlyOnceWith(opened_view);
        }
        window.location.hash = "";
        close.mockClear();

        // A question keeps them.
        const question = document.createElement("div");
        question.className = "popover-confirm";
        run.mockImplementationOnce(() => {
            popover.append(question);
            return true;
        });
        press("e", {target: item});
        expect(close).not.toHaveBeenCalled();
        run.mockClear();
        press("e", {target: item});
        question.remove();
        // As does anything else that is open.
        end();
        press("e", {target: item});
        expect(run).not.toHaveBeenCalled();
    });

    it("gives an overlay's handler the keys pressed inside the overlay", () => {
        const dispatcher = make_dispatcher();
        const dialog = document.createElement("dialog");
        const button = document.createElement("button");
        dialog.append(button);
        document.body.append(dialog);
        let open = true;
        const order: string[] = [];
        dispatcher.register({
            keys: ["V"],
            priority: hotkey_priority.app,
            run() {
                order.push("app");
                return true;
            },
        });
        dispatcher.register({
            keys: ["V"],
            priority: hotkey_priority.overlay,
            overlay: () => (open ? dialog : undefined),
            run() {
                order.push("overlay");
                return true;
            },
        });
        expect(press("v", {target: button}).defaultPrevented).toBe(true);
        // Outside the overlay, or in a menu of its own, the overlay's
        // handler does not run.
        press("v");
        const menu = document.createElement("div");
        menu.setAttribute("role", "menu");
        const item = document.createElement("button");
        menu.append(item);
        dialog.append(menu);
        press("v", {target: item});
        open = false;
        press("v", {target: button});
        expect(order).toEqual(["overlay", "app"]);
    });

    it("keeps the app's keys from an open settings page that lost the focus", () => {
        const dispatcher = make_dispatcher();
        const page = document.createElement("div");
        page.setAttribute("role", "dialog");
        page.setAttribute("aria-modal", "true");
        const order: string[] = [];
        dispatcher.register({
            keys: ["T", "Escape"],
            priority: hotkey_priority.app,
            run() {
                order.push("app");
                return true;
            },
        });
        dispatcher.register({
            keys: ["Escape"],
            priority: hotkey_priority.fallback,
            overlay: () => page,
            run() {
                order.push("overlay");
                return true;
            },
        });
        document.body.append(page);
        press("t");
        press("Escape");
        page.remove();
        press("t");
        expect(order).toEqual(["overlay", "app"]);
    });

    it("stops giving keys to a removed handler", () => {
        const dispatcher = make_dispatcher();
        const run = vi.fn(() => true);
        const remove = dispatcher.register({keys: ["N"], priority: hotkey_priority.app, run});
        remove();
        remove();
        press("n");
        expect(run).not.toHaveBeenCalled();
    });
});

describe("register_hotkeys", () => {
    it("listens on the window while handlers are registered", () => {
        const run = vi.fn(() => true);
        const remove = register_hotkeys({keys: ["N"], priority: hotkey_priority.app, run});
        const event = press("n");
        expect(run).toHaveBeenCalledOnce();
        expect(event.defaultPrevented).toBe(true);
        remove();
        remove();
        expect(press("n").defaultPrevented).toBe(false);
        expect(run).toHaveBeenCalledOnce();
    });
});
