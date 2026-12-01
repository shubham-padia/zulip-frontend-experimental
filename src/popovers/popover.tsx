// A popover next to what opened it, in the Frosted glass look, as
// Zulip's popover_menus.ts opens its tippy.js popovers. It shows in
// the browser's top layer, placed by compute_popover_position, and
// moves with its anchor when the window scrolls or resizes; on a
// narrow screen, it is a sheet along the bottom instead. It
// closes on Esc and on a press outside it, keeps Tab inside it, and
// moves between its items with the arrow keys. Closing with the
// keyboard, or by choosing an item, returns focus to the anchor.

import "./popover.css";

import type {JSX} from "@solidjs/web";
import {For, Show, createEffect, onSettled} from "solid-js";

import type {PopoverPlacement, Rect} from "./popover_position.ts";
import {compute_popover_position} from "./popover_position.ts";
import {end_popover, focus_popover, place_popover} from "./popover_sheet.ts";

// What a popover opens next to: an element, or a point, for a menu
// opened with a right click.
export type PopoverAnchor = HTMLElement | {x: number; y: number};

// Why a popover closes. Only a press outside leaves focus where the
// press put it.
export type PopoverCloseReason = "escape" | "outside" | "item";

const ITEM_SELECTOR = ".popover-menu-item:not([aria-disabled='true'])";
const FOCUSABLE_SELECTOR = [
    "a[href]",
    "button:not(:disabled)",
    "input:not(:disabled)",
    "[tabindex]:not([tabindex='-1'])",
].join(", ");

function anchor_rect(anchor: PopoverAnchor): Rect {
    if (anchor instanceof HTMLElement) {
        return anchor.getBoundingClientRect();
    }
    return {left: anchor.x, top: anchor.y, right: anchor.x, bottom: anchor.y};
}

export function popover_menu_items(popover: HTMLElement): HTMLElement[] {
    return [...popover.querySelectorAll<HTMLElement>(ITEM_SELECTOR)];
}

// Moves focus between the items for the arrow, Home and End keys,
// wrapping around, as Zulip's popover menus do. Returns whether it
// handled the key.
export function move_menu_focus(popover: HTMLElement, key: string): boolean {
    const items = popover_menu_items(popover);
    if (items.length === 0) {
        return false;
    }
    const index = items.findIndex((item) => item === document.activeElement);
    let next: number;
    switch (key) {
        case "ArrowDown":
            next = index + 1;
            break;
        case "ArrowUp":
            next = index <= 0 ? items.length - 1 : index - 1;
            break;
        case "Home":
            next = 0;
            break;
        case "End":
            next = items.length - 1;
            break;
        default:
            return false;
    }
    items[next % items.length]!.focus();
    return true;
}

// Tab and Shift+Tab cycle through what can take focus in the
// popover, so that focus stays in it until it closes.
function trap_tab(popover: HTMLElement, event: KeyboardEvent): void {
    const focusable = [...popover.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)];
    const first = focusable[0];
    const last = focusable.at(-1);
    event.preventDefault();
    if (first === undefined || last === undefined) {
        return;
    }
    const index = focusable.findIndex((element) => element === document.activeElement);
    if (event.shiftKey) {
        (index <= 0 ? last : focusable[index - 1]!).focus();
    } else {
        (index === -1 || index === focusable.length - 1 ? first : focusable[index + 1]!).focus();
    }
}

export function Popover(props: {
    anchor: PopoverAnchor;
    placement: PopoverPlacement;
    label: string;
    // "menu" for a list of actions, "dialog" for a card.
    role: "menu" | "dialog";
    class: string;
    on_close: (reason: PopoverCloseReason) => void;
    // Whether a key, such as the shortcut that opened the popover,
    // closes it as Esc does.
    closes_on_key?: (event: KeyboardEvent) => boolean;
    children: JSX.Element;
}): JSX.Element {
    let popover: HTMLDivElement | undefined;
    let shown = false;

    function place_anchored(): void {
        if (popover === undefined) {
            return;
        }
        const position = compute_popover_position(
            anchor_rect(props.anchor),
            {width: popover.offsetWidth, height: popover.offsetHeight},
            {width: window.innerWidth, height: window.innerHeight},
            props.placement,
        );
        popover.style.setProperty("left", `${position.left}px`);
        popover.style.setProperty("top", `${position.top}px`);
        popover.style.setProperty(
            "transform-origin",
            `${position.origin_x}px ${position.origin_y}px`,
        );
    }

    function place(): void {
        if (popover !== undefined && shown) {
            place_popover(popover, place_anchored);
        }
    }

    function close(reason: PopoverCloseReason): void {
        const anchor = props.anchor;
        props.on_close(reason);
        if (reason !== "outside" && anchor instanceof HTMLElement && anchor.isConnected) {
            anchor.focus({preventScroll: true});
        }
    }

    function on_keydown(event: KeyboardEvent): void {
        if (popover === undefined) {
            return;
        }
        if (event.key === "Escape" || props.closes_on_key?.(event) === true) {
            event.preventDefault();
            event.stopPropagation();
            close("escape");
        } else if (event.key === "Tab") {
            trap_tab(popover, event);
        } else if (move_menu_focus(popover, event.key)) {
            event.preventDefault();
        }
    }

    onSettled(() => {
        if (popover === undefined) {
            return undefined;
        }
        const element = popover;
        element.showPopover();
        shown = true;
        place();
        focus_popover(element, popover_menu_items(element)[0]);

        // A press on the anchor is left to the anchor, which toggles
        // the popover.
        const on_pointerdown = (event: PointerEvent): void => {
            const target = event.target;
            if (
                !(target instanceof Node) ||
                element.contains(target) ||
                (props.anchor instanceof HTMLElement && props.anchor.contains(target))
            ) {
                return;
            }
            close("outside");
        };
        // The anchor may scroll or be redrawn; a popover whose anchor
        // left the page closes.
        const on_layout_change = (): void => {
            if (props.anchor instanceof HTMLElement && !props.anchor.isConnected) {
                props.on_close("outside");
                return;
            }
            place();
        };
        document.addEventListener("pointerdown", on_pointerdown, {capture: true});
        window.addEventListener("scroll", on_layout_change, {capture: true});
        window.addEventListener("resize", on_layout_change);
        return () => {
            document.removeEventListener("pointerdown", on_pointerdown, true);
            window.removeEventListener("scroll", on_layout_change, true);
            window.removeEventListener("resize", on_layout_change);
            end_popover(element);
            if (element.isConnected) {
                element.hidePopover();
            }
        };
    });

    // An anchor drawn again moves the popover to its new element.
    createEffect(
        () => props.anchor,
        () => {
            place();
        },
    );

    return (
        <div
            ref={(element) => {
                popover = element;
            }}
            class={["popover-menu", props.class]}
            popover="manual"
            role={props.role}
            aria-label={props.label}
            tabindex="-1"
            onKeyDown={on_keydown}
            onClick={(event) => {
                // Choosing an item closes the popover, unless the item
                // asks for more, such as a confirmation.
                const item =
                    event.target instanceof Element
                        ? event.target.closest<HTMLElement>(".popover-menu-item")
                        : null;
                if (item !== null && item.dataset["keepOpen"] === undefined) {
                    close("item");
                }
            }}
        >
            {props.children}
        </div>
    );
}

export function PopoverMenuItem(props: {
    icon: JSX.Element;
    // Text, or text with markup, such as a name in bold.
    label: JSX.Element;
    on_click?: () => void;
    // A link, such as to a narrow, instead of a button.
    href?: string;
    danger?: boolean;
    // Leaves the popover open when chosen.
    keep_open?: boolean;
    class?: string;
    // The keyboard shortcut to show, such as "Shift R", as Zulip's
    // popover_hotkey_hints.
    hotkey?: string | undefined;
}): JSX.Element {
    const classes = (): (string | Record<string, boolean>)[] => [
        "popover-menu-item",
        props.class ?? "",
        {"popover-menu-item-danger": props.danger === true},
    ];
    const content = (): JSX.Element => (
        <>
            {props.icon}
            <span class="popover-menu-item-label">{props.label}</span>
            <Show when={props.hotkey}>
                {(hotkey) => (
                    <span class="popover-menu-hotkey" aria-hidden="true">
                        <For each={hotkey().split(" ")}>{(key) => <kbd>{key}</kbd>}</For>
                    </span>
                )}
            </Show>
        </>
    );
    return (
        <Show
            when={props.href}
            fallback={
                <button
                    type="button"
                    class={classes()}
                    role="menuitem"
                    data-keep-open={props.keep_open === true ? "" : undefined}
                    onClick={() => props.on_click?.()}
                >
                    {content()}
                </button>
            }
        >
            {(href) => (
                <a
                    class={classes()}
                    role="menuitem"
                    href={href()}
                    data-keep-open={props.keep_open === true ? "" : undefined}
                    onClick={() => props.on_click?.()}
                >
                    {content()}
                </a>
            )}
        </Show>
    );
}

export function PopoverMenuSeparator(): JSX.Element {
    return <div class="popover-menu-separator" role="separator" />;
}
