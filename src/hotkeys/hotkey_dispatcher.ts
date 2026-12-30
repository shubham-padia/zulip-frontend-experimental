// The one place keyboard shortcuts are dispatched, as zulip/zulip's
// web/src/hotkey.ts process_keydown (Apache-2.0). Features register
// handlers for the hotkey names they handle; the dispatcher gives a
// key press to the handlers in priority order until one handles it.

import {onSettled} from "solid-js";

import {has_mac_keyboard} from "../compose/compose_textarea.ts";

import {hotkey_name} from "./hotkey_name.ts";
import {goes_through_menus, run_past_menus} from "./menu_hotkeys.ts";

export type HotkeyHandler = {
    // Names as hotkey_name gives them, such as "R" or "Shift+R". A
    // handler of "Escape" also gets "Ctrl+[", which is Esc in Zulip.
    keys: readonly string[];
    // Handlers with a higher priority get a key first; see
    // hotkey_priority.
    priority: number;
    // Whether the handler also gets keys typed into a text field.
    // Most shortcuts are letters, which are text there.
    while_typing?: boolean;
    // For an overlay's handler, such as a modal dialog's: the
    // overlay's element while it is open. The handler then gets only
    // the keys pressed inside it, even though dialogs otherwise keep
    // their keys from the dispatcher.
    overlay?: () => Element | undefined;
    // Whether what the key does shows in the menu that is open, which
    // otherwise closes.
    keeps_menus?: (key: string) => boolean;
    // Returns whether it handled the key, which then goes to no other
    // handler, nor to the browser.
    run: (key: string, event: KeyboardEvent) => boolean;
};

// Where a feature's handlers come in the order. For Esc, this is
// Zulip's order: an overlay closes before the compose box, and only
// with nothing else open does Esc leave a text field or go home.
export const hotkey_priority = {
    overlay: 400,
    compose: 300,
    feed: 200,
    app: 100,
    fallback: 0,
};

export type HotkeyDispatcher = {
    // Returns a function that removes the handler.
    register: (handler: HotkeyHandler) => () => void;
    // Returns whether a handler handled the key.
    handle_keydown: (event: KeyboardEvent) => boolean;
};

// Whether a key press goes to a text field, where letters are text
// rather than keyboard shortcuts.
export function is_typing_target(target: EventTarget | null): boolean {
    return (
        target instanceof HTMLElement &&
        (target.isContentEditable ||
            target instanceof HTMLTextAreaElement ||
            (target instanceof HTMLInputElement &&
                !["button", "checkbox", "radio", "reset", "submit"].includes(target.type)) ||
            target instanceof HTMLSelectElement)
    );
}

// Whether a handler's keys include the key, as Zulip's
// KEYDOWN_MAPPINGS, where Ctrl+[ is another name for Esc.
function handles_key(handler: HotkeyHandler, key: string): boolean {
    return handler.keys.includes(key) || (key === "Ctrl+[" && handler.keys.includes("Escape"));
}

// Menus, dialogs and lists handle their own keys, such as the arrow
// keys and Esc, as Zulip's popovers and modals do. Tooltips and toasts
// are popovers only to show over modal dialogs, and take no keys.
const key_owning_widget_selector =
    "dialog, [popover]:not(.toast-stack), [role='dialog'], [role='alertdialog'], [role='menu'], [role='listbox']";

function in_key_owning_widget(target: EventTarget | null): boolean {
    return target instanceof Element && target.closest(key_owning_widget_selector) !== null;
}

// The full-screen overlays that are not <dialog> elements, such as
// settings.
const page_overlay_selector = "[role='dialog'][aria-modal='true']";

// An open popover or modal dialog takes the keys, even while focus
// is outside it; the browser closes it on Esc.
function open_popovers_and_modals(): Element[] {
    const overlays = [...document.querySelectorAll(page_overlay_selector)];
    try {
        return [
            ...overlays,
            ...document.querySelectorAll(
                ":popover-open:not([role='tooltip'], .toast-stack), dialog:modal",
            ),
        ];
    } catch {
        // A browser, or the unit tests' DOM, that does not know these
        // selectors has no such popovers.
        return overlays;
    }
}

// Whether a key press is for an open overlay: inside it, and not in
// a menu or list of its own, which handles its keys.
function in_overlay(overlay: Element | undefined, target: EventTarget | null): boolean {
    if (overlay !== undefined && target === document.body) {
        // The page has the focus once the focused element is gone,
        // such as a row that left the overlay's list.
        const dialogs = document.querySelectorAll(`dialog[open], ${page_overlay_selector}`);
        return dialogs.length === 1 && dialogs[0] === overlay;
    }
    if (overlay === undefined || !(target instanceof Element) || !overlay.contains(target)) {
        return false;
    }
    const widget = target.closest(key_owning_widget_selector);
    return widget === null || !overlay.contains(widget) || widget === overlay;
}

export function create_hotkey_dispatcher(options: {is_mac: () => boolean}): HotkeyDispatcher {
    // Sorted by priority, highest first; in registration order within
    // a priority.
    const handlers: HotkeyHandler[] = [];

    function handle_keydown(event: KeyboardEvent): boolean {
        if (event.defaultPrevented || event.isComposing) {
            return false;
        }
        const key = hotkey_name(event, options.is_mac());
        if (key === undefined) {
            return false;
        }
        const open_widgets = open_popovers_and_modals();
        const through_menus = goes_through_menus(key, open_widgets);
        const in_widget =
            !through_menus && (in_key_owning_widget(event.target) || open_widgets.length > 0);
        // A copy, since a handler can register or remove handlers.
        const current_handlers = [...handlers];
        for (const handler of current_handlers) {
            if (!handles_key(handler, key)) {
                continue;
            }
            if (handler.overlay === undefined) {
                if (in_widget) {
                    continue;
                }
            } else if (!in_overlay(handler.overlay(), event.target)) {
                continue;
            }
            // Asked for each handler, as one can move focus, such as
            // the compose box that closes on Esc.
            if (handler.while_typing !== true && is_typing_target(document.activeElement)) {
                continue;
            }
            const run = (): boolean => handler.run(key, event);
            const is_handled =
                through_menus && handler.overlay === undefined
                    ? run_past_menus(run, handler.keeps_menus?.(key) === true)
                    : run();
            if (is_handled) {
                event.preventDefault();
                return true;
            }
        }
        return false;
    }

    return {
        register(handler) {
            const index = handlers.findIndex((other) => other.priority < handler.priority);
            handlers.splice(index === -1 ? handlers.length : index, 0, handler);
            return () => {
                const handler_index = handlers.indexOf(handler);
                if (handler_index !== -1) {
                    handlers.splice(handler_index, 1);
                }
            };
        },
        handle_keydown,
    };
}

let app_dispatcher: HotkeyDispatcher | undefined;
let registered_count = 0;

// The app's dispatcher. It listens on the window while it has
// handlers, so that handlers of the page's elements, which Solid
// runs on the document, can take a key first and stop it.
function app_hotkey_dispatcher(): HotkeyDispatcher {
    app_dispatcher ??= create_hotkey_dispatcher({is_mac: has_mac_keyboard});
    return app_dispatcher;
}

function on_window_keydown(event: KeyboardEvent): void {
    app_hotkey_dispatcher().handle_keydown(event);
}

export function register_hotkeys(handler: HotkeyHandler): () => void {
    const unregister = app_hotkey_dispatcher().register(handler);
    if (registered_count === 0) {
        window.addEventListener("keydown", on_window_keydown);
    }
    registered_count += 1;
    let registered = true;
    return () => {
        if (!registered) {
            return;
        }
        registered = false;
        unregister();
        registered_count -= 1;
        if (registered_count === 0) {
            window.removeEventListener("keydown", on_window_keydown);
        }
    };
}

// Registers a handler while the calling component is mounted.
export function use_hotkeys(handler: HotkeyHandler): void {
    onSettled(() => register_hotkeys(handler));
}
