// A navbar button with a menu under it, in the Frosted look, for
// the menus Zulip opens from its navbar: the help menu, the gear
// menu and the personal menu. The menu is a popover, so the browser
// closes it on Esc and on a click outside, and returns focus to the
// button. As in Zulip's popover menus, the arrow keys, J and K move
// between the items, and the left and right arrow keys go to the
// menu beside it.

import "./navbar_menu.css";

import type {JSX} from "@solidjs/web";
import {Show, createSignal, createUniqueId, onCleanup} from "solid-js";

import {let_hotkeys_through} from "../hotkeys/menu_hotkeys.ts";
import type {IconComponent} from "../icons.tsx";
import {is_escape_press, menu_focus_key, move_menu_focus} from "../popovers/menu_keys.ts";
import {MenuHotkey} from "../popovers/popover.tsx";
import {end_popover, focus_popover, place_popover} from "../popovers/popover_sheet.ts";
import {watch_sheet_closing} from "../popovers/sheet_gestures.ts";
import {on_leave_view_while} from "../routing/on_leave_view.ts";

import {is_page_rtl} from "./page_direction.ts";

// How far below the button the menu opens.
const MENU_OFFSET_PX = 6;

// The navbar's items that the left and right arrow keys move
// between, as Zulip's .navbar-item: the menu buttons, then the
// button that shows the user list.
const NAVBAR_ITEM_SELECTOR = ".navbar-menu-button, .right-sidebar-toggle-button";

// What the arrow keys move between: the items, the controls, such
// as for the font size, and links in the menu's header.
const MENU_ENTRY_SELECTOR = ".navbar-menu-item, .navbar-menu-control, .navbar-menu-link";

function is_shown(element: HTMLElement): boolean {
    // jsdom, in the unit tests, lacks checkVisibility.
    return !("checkVisibility" in element) || element.checkVisibility();
}

// As Zulip's navbar_menus.handle_keyboard_events, the left and
// right arrow keys go from a navbar menu, or its button, to the
// menu beside it, which they open, or to the user list button,
// which they focus.
function adjacent_navbar_item(from: HTMLElement, step: 1 | -1): HTMLElement | undefined {
    const navbar_items = [...document.querySelectorAll<HTMLElement>(NAVBAR_ITEM_SELECTOR)].filter(
        (item) => item === from || is_shown(item),
    );
    const index = navbar_items.indexOf(from);
    return index === -1 ? undefined : navbar_items[index + step];
}

function open_navbar_item(item: HTMLElement): void {
    const menu_id = item.getAttribute("popovertarget");
    const menu =
        menu_id === null ? null : document.querySelector<HTMLElement>(`#${CSS.escape(menu_id)}`);
    if (menu === null) {
        item.focus();
    } else {
        menu.showPopover();
        // The toggle event, which focuses a menu that a click opens,
        // comes later; a quick second key press should find the focus
        // in the menu already.
        focus_popover(menu, menu.querySelector<HTMLElement>(".navbar-menu-item") ?? undefined);
    }
}

// The step of a left or right arrow key press without modifiers.
function sideways_step(event: KeyboardEvent): 1 | -1 | undefined {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) {
        return undefined;
    }
    return event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : undefined;
}

export function NavbarMenu(props: {
    label: string;
    button_class: string;
    // The keys of the hotkey that opens the menu, for its tooltip.
    tooltip_hotkey?: string;
    menu_class: string;
    button: JSX.Element;
    // Shown above the items, such as the user's name.
    header?: JSX.Element;
    // The menu's element, for a keyboard shortcut that opens it.
    menu_ref?: (element: HTMLElement) => void;
    children: JSX.Element;
}): JSX.Element {
    const menu_id = createUniqueId();
    const [open, set_open] = createSignal(false);
    let button: HTMLButtonElement | undefined;
    let menu: HTMLDivElement | undefined;
    let stop_sheet_closing: (() => void) | undefined;
    let end_hotkeys: (() => void) | undefined;
    onCleanup(() => {
        stop_sheet_closing?.();
        end_hotkeys?.();
        if (menu !== undefined) {
            end_popover(menu);
        }
    });
    on_leave_view_while(open, () => {
        menu?.hidePopover();
    });

    const items = (menu: HTMLElement): HTMLElement[] => [
        ...menu.querySelectorAll<HTMLElement>(MENU_ENTRY_SELECTOR),
    ];

    // The menu's end edge lines up with the button's.
    function place_menu(menu: HTMLElement): void {
        if (button === undefined) {
            return;
        }
        const rect = button.getBoundingClientRect();
        menu.style.setProperty("--navbar-menu-top", `${rect.bottom + MENU_OFFSET_PX}px`);
        const window_width = document.documentElement.clientWidth;
        const [edge, distance] = is_page_rtl()
            ? ["left", rect.left]
            : ["right", window_width - rect.right];
        menu.style.setProperty(edge, `${Math.max(8, distance)}px`);
    }

    function on_menu_key(event: KeyboardEvent): void {
        if (!(event.currentTarget instanceof HTMLElement)) {
            return;
        }
        const menu = event.currentTarget;
        if (event.key === "Tab") {
            // Tab leaves the menu, as from Zulip's popover menus.
            menu.hidePopover();
            return;
        }
        if (is_escape_press(event)) {
            // The browser closes it on Esc alone.
            event.preventDefault();
            menu.hidePopover();
            return;
        }
        const step = sideways_step(event);
        const target =
            step === undefined || button === undefined
                ? undefined
                : adjacent_navbar_item(button, step);
        if (target !== undefined) {
            event.preventDefault();
            menu.hidePopover();
            open_navbar_item(target);
        } else if (move_menu_focus(items(menu), menu_focus_key(event))) {
            event.preventDefault();
        }
    }

    return (
        <>
            <button
                ref={(element) => {
                    button = element;
                }}
                type="button"
                class={["navbar-menu-button", props.button_class]}
                popovertarget={menu_id}
                aria-label={props.label}
                data-tooltip={props.label}
                data-tooltip-hotkey={props.tooltip_hotkey}
                aria-haspopup="menu"
                aria-expanded={open() ? "true" : "false"}
                onKeyDown={(event) => {
                    const step = sideways_step(event);
                    const target =
                        step === undefined
                            ? undefined
                            : adjacent_navbar_item(event.currentTarget, step);
                    if (target !== undefined) {
                        event.preventDefault();
                        open_navbar_item(target);
                    }
                }}
            >
                {props.button}
            </button>
            <div
                ref={(element) => {
                    props.menu_ref?.(element);
                    menu = element;
                    element.addEventListener("beforetoggle", (event) => {
                        end_hotkeys?.();
                        end_hotkeys = undefined;
                        if (event.newState === "open") {
                            end_hotkeys = let_hotkeys_through(element, () => {
                                element.hidePopover();
                            });
                            place_popover(element, () => {
                                place_menu(element);
                            });
                        }
                    });
                    element.addEventListener("toggle", (event) => {
                        set_open(event.newState === "open");
                        stop_sheet_closing?.();
                        stop_sheet_closing = undefined;
                        if (event.newState === "open") {
                            stop_sheet_closing = watch_sheet_closing(element, () => {
                                element.hidePopover();
                            });
                            if (!element.contains(document.activeElement)) {
                                focus_popover(
                                    element,
                                    items(element).find(
                                        (item) => !item.classList.contains("navbar-menu-link"),
                                    ),
                                );
                            }
                        } else {
                            end_popover(element);
                        }
                    });
                    // Choosing an item, such as a link, closes the
                    // menu. Controls, such as for the font size,
                    // leave it open.
                    element.addEventListener("click", (event) => {
                        if (
                            event.target instanceof Element &&
                            event.target.closest(".navbar-menu-item, .navbar-menu-link") !== null
                        ) {
                            element.hidePopover();
                        }
                    });
                }}
                id={menu_id}
                class={["popover-menu", "page-colors", "navbar-menu", props.menu_class]}
                popover="auto"
                onKeyDown={on_menu_key}
            >
                {props.header}
                <div role="menu" aria-label={props.label}>
                    {props.children}
                </div>
            </div>
        </>
    );
}

// A menu item that is a link, to a narrow or, in a new tab, to a
// page of the Zulip server.
export function NavbarMenuLink(props: {
    href: string;
    icon: IconComponent;
    label: string;
    external?: boolean;
    // May prevent the default, to do something else than the link.
    on_click?: (event: MouseEvent) => void;
}): JSX.Element {
    return (
        <a
            class="popover-menu-item navbar-menu-item"
            role="menuitem"
            href={props.href}
            {...(props.external === true && {target: "_blank", rel: "noopener noreferrer"})}
            onClick={(event) => {
                props.on_click?.(event);
            }}
        >
            {props.icon({class: "popover-menu-item-icon"})}
            <span class="popover-menu-item-label">{props.label}</span>
        </a>
    );
}

export function NavbarMenuButton(props: {
    icon: IconComponent;
    label: string;
    // The keyboard shortcut to show, for MenuHotkey.
    hotkey?: string;
    on_click: () => void;
}): JSX.Element {
    return (
        <button
            type="button"
            class="popover-menu-item navbar-menu-item"
            role="menuitem"
            onClick={() => {
                props.on_click();
            }}
        >
            {props.icon({class: "popover-menu-item-icon"})}
            <span class="popover-menu-item-label">{props.label}</span>
            <Show when={props.hotkey}>{(hotkey) => <MenuHotkey keys={hotkey()} />}</Show>
        </button>
    );
}
