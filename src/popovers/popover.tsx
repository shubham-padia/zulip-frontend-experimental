// A popover next to what opened it, in the Frosted glass look, as
// Zulip's popover_menus.ts opens its tippy.js popovers. It shows in
// the browser's top layer, placed by compute_popover_position, and
// moves with its anchor when the window scrolls or resizes, until the
// anchor is out of view; on a narrow screen, it is a sheet along the
// bottom instead. It closes on Esc, on a press outside it and when the
// URL changes, keeps Tab inside it, and moves between its items with
// the arrow keys. Closing with the keyboard, or by choosing an item,
// returns focus to the anchor, unless the item moved it elsewhere.

import "./popover.css";

import type {JSX} from "@solidjs/web";
import {For, Show, createEffect, onSettled, untrack} from "solid-js";

import {trap_tab} from "../focus_trap.ts";
import {is_typing_target} from "../hotkeys/hotkey_dispatcher.ts";
import {let_hotkeys_through} from "../hotkeys/menu_hotkeys.ts";
import type {IconComponent} from "../icons.tsx";
import {is_page_rtl} from "../layout/page_direction.ts";
import {on_leave_view} from "../routing/on_leave_view.ts";

import {
    is_escape_press,
    menu_focus_key,
    move_menu_focus,
    move_menu_grid_focus,
} from "./menu_keys.ts";
import type {PopoverPlacement, PopoverSide, Rect} from "./popover_position.ts";
import {
    compute_popover_position,
    mirrored_placement,
    room_beside_anchor,
} from "./popover_position.ts";
import {
    end_popover,
    focus_popover,
    ignore_rest_of_tap,
    is_sheet_mode,
    place_popover,
} from "./popover_sheet.ts";
import {watch_sheet_closing} from "./sheet_gestures.ts";

// What a popover opens next to: an element, or a point in one, from
// its top left corner, for a menu opened with a right click.
export type PopoverAnchor = HTMLElement | {element: HTMLElement; x: number; y: number};

// Why a popover closes. Only a press outside leaves focus where the
// press put it. A "shortcut" is one of the page's, that did something.
export type PopoverCloseReason = "escape" | "outside" | "item" | "shortcut";

// The padding of .popover-menu.
const NESTED_PADDING_PX = 6;

// A card's main actions are buttons in the look of the app's others,
// with the class popover-button.
const ITEM_SELECTOR =
    ".popover-menu-item:not([aria-disabled='true']), .popover-menu-choice, .popover-button, .popover-confirm button";

function anchor_rect(anchor: PopoverAnchor): Rect {
    if (anchor instanceof HTMLElement) {
        return anchor.getBoundingClientRect();
    }
    const corner = anchor.element.getBoundingClientRect();
    const left = corner.left + anchor.x;
    const top = corner.top + anchor.y;
    return {left, top, right: left, bottom: top};
}

function anchor_element(anchor: PopoverAnchor): HTMLElement {
    return anchor instanceof HTMLElement ? anchor : anchor.element;
}

// Whether a scroll took the anchor out of what scrolled. A sheet
// leaves its anchor, so it stays.
function is_scrolled_away(anchor: PopoverAnchor, event: Event): boolean {
    const scroller = event.target;
    if (
        is_sheet_mode() ||
        event.type !== "scroll" ||
        !(scroller instanceof HTMLElement) ||
        !scroller.contains(anchor_element(anchor))
    ) {
        return false;
    }
    const rect = anchor_rect(anchor);
    const visible = scroller.getBoundingClientRect();
    return (
        rect.bottom < visible.top ||
        rect.top > visible.bottom ||
        rect.right < visible.left ||
        rect.left > visible.right
    );
}

// Whether an element is in a popover that is drawn in this part of
// another one, such as a list that opens beside a menu's item.
function in_nested_popover(part: HTMLElement, element: EventTarget | null): boolean {
    const closest = element instanceof Element ? element.closest(".popover-menu") : null;
    return closest !== null && closest !== part && part.contains(closest);
}

export function popover_menu_items(part: HTMLElement): HTMLElement[] {
    return [...part.querySelectorAll<HTMLElement>(ITEM_SELECTOR)].filter(
        (item) => !in_nested_popover(part, item),
    );
}

// Where the focus starts. As in Zulip's confirm_dialog.ts, a question
// starts at the button that confirms it.
function first_focus(part: HTMLElement): HTMLElement | undefined {
    return (
        part.querySelector<HTMLElement>(":scope .popover-confirm-accept") ??
        popover_menu_items(part)[0]
    );
}

// After part of a popover changes, such as to ask a question, focuses
// its first item, or the question's answer.
export function focus_first_item(get_part: () => HTMLElement | null | undefined): void {
    queueMicrotask(() => {
        const part = get_part();
        if (part !== null && part !== undefined) {
            first_focus(part)?.focus();
        }
    });
}

// Whether an element shows its focus, as it does after a key press,
// but not after a press of the mouse.
function shows_focus(element: Element): boolean {
    try {
        return element.matches(":focus-visible");
    } catch {
        // A DOM that does not know the selector, such as the unit
        // tests', shows all focus.
        return true;
    }
}

// What the layer that shows the open popover gives each of them, to
// pass on to Popover.
export type PopoverFrame = {
    anchor: PopoverAnchor;
    placement: PopoverPlacement;
    on_close: (reason: PopoverCloseReason) => void;
};

export function Popover(
    props: PopoverFrame & {
        label: string;
        // "menu" for a list of actions, "dialog" for a card.
        role: "menu" | "dialog";
        class: string;
        // Starts at the checked item, for a menu that is one list of
        // choices.
        focus_checked?: boolean;
        // Never covers the anchor, which says what is chosen here. Its
        // content fits in the height --popover-room.
        keeps_anchor_in_view?: boolean;
        // How many items stand in a row, where they are not one below
        // the other.
        columns?: number;
        // Whether a key, such as the shortcut that opened the popover,
        // closes it as Esc does.
        closes_on_key?: (event: KeyboardEvent) => boolean;
        // Leaves Esc to the popover that this one is drawn in.
        leaves_escape?: boolean;
        // Gives the focus back in the anchor's place, unless a press
        // outside closed the popover.
        return_focus?: ((by_keyboard: boolean) => void) | undefined;
        children: JSX.Element;
    },
): JSX.Element {
    let popover: HTMLDivElement | undefined;
    let shown = false;
    // The item focused on opening, while the user has not seen that
    // focus. A key press shows focus, so this lasts until the first.
    let unseen_focus: Element | undefined;

    // The popover that this one is drawn in, if any.
    function holder(): Element | null {
        return popover?.parentElement?.closest(".popover-menu") ?? null;
    }

    // Beside an item of another popover, it opens beside that popover,
    // with its first item level with that one.
    function rect_beside_holder(anchor: Rect, placement: PopoverPlacement): Rect {
        const is_beside = placement === "right-start" || placement === "left-start";
        const rect = is_beside ? holder()?.getBoundingClientRect() : undefined;
        return rect === undefined || popover === undefined
            ? anchor
            : {
                  ...anchor,
                  left: rect.left,
                  right: rect.right,
                  top: anchor.top - popover.clientTop - NESTED_PADDING_PX,
              };
    }

    // Limits the popover to the room on one side of its anchor, and tells
    // which. Above it, what is typed in must not move down as the list
    // below gets shorter.
    function keep_anchor_in_view(element: HTMLElement): PopoverSide | undefined {
        const room = room_beside_anchor(
            anchor_rect(untrack(() => props.anchor)),
            window.innerHeight,
        );
        if (room === undefined) {
            element.style.removeProperty("--popover-room");
        } else {
            element.style.setProperty("--popover-room", `${room.height}px`);
        }
        if (room?.side === "above") {
            element.style.setProperty(
                "min-height",
                `${Math.min(element.offsetHeight, room.height)}px`,
            );
        } else {
            element.style.removeProperty("min-height");
        }
        return room?.side;
    }

    function place_anchored(): void {
        // Without its anchor, it stays where it is.
        if (popover === undefined || !anchor_element(untrack(() => props.anchor)).isConnected) {
            return;
        }
        const side = untrack(() => props.keeps_anchor_in_view === true)
            ? keep_anchor_in_view(popover)
            : undefined;
        const placement = untrack(() => props.placement);
        const position = compute_popover_position(
            // Untracked: an effect of its own moves the popover to a
            // new anchor.
            rect_beside_holder(anchor_rect(untrack(() => props.anchor)), placement),
            {width: popover.offsetWidth, height: popover.offsetHeight},
            {width: window.innerWidth, height: window.innerHeight},
            is_page_rtl() ? mirrored_placement[placement] : placement,
            side,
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

    function close(reason: PopoverCloseReason, by_keyboard = true): void {
        const {return_focus} = props;
        const anchor = anchor_element(props.anchor);
        // An item or a shortcut may have moved focus on purpose, such
        // as to the compose box, which keeps it.
        const active = document.activeElement;
        const focus_moved_away =
            (reason === "item" || reason === "shortcut") &&
            active !== null &&
            active !== document.body &&
            popover?.contains(active) !== true;
        props.on_close(reason);
        if (reason === "outside" || focus_moved_away) {
            return;
        }
        if (return_focus !== undefined) {
            return_focus(by_keyboard);
        } else if (anchor.isConnected) {
            anchor.focus({preventScroll: true});
        }
    }

    function move_focus(event: KeyboardEvent, focus_unseen: boolean): boolean {
        if (popover === undefined) {
            return false;
        }
        const items = popover_menu_items(popover);
        const key = menu_focus_key(event);
        if (props.columns === undefined) {
            return move_menu_focus(items, key, focus_unseen);
        }
        // Alt with Left is the browser's Back.
        const has_modifier = event.altKey || event.ctrlKey || event.metaKey;
        return !has_modifier && move_menu_grid_focus(items, key, props.columns, focus_unseen);
    }

    function on_keydown(event: KeyboardEvent): void {
        if (popover === undefined) {
            return;
        }
        const focus_unseen = unseen_focus !== undefined && unseen_focus === document.activeElement;
        unseen_focus = undefined;
        if (is_escape_press(event) && props.leaves_escape === true) {
            return;
        }
        if (is_escape_press(event) || props.closes_on_key?.(event) === true) {
            event.preventDefault();
            event.stopPropagation();
            close("escape");
        } else if (in_nested_popover(popover, event.target)) {
            // That popover moves its own focus.
            return;
        } else if (event.key === "Tab") {
            trap_tab(popover, event);
        } else if (!is_typing_target(event.target) && move_focus(event, focus_unseen)) {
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
        const items = popover_menu_items(element);
        const checked = untrack(() => props.focus_checked === true)
            ? items.find((item) => item.getAttribute("aria-checked") === "true")
            : undefined;
        focus_popover(element, checked ?? first_focus(element));
        const focused = document.activeElement;
        if (focused !== null && focused !== element && !shows_focus(focused)) {
            unseen_focus = focused;
        }

        // An item may go while it has the focus, such as when someone
        // else deactivates the person on a card. The browser then
        // drops the focus, and the next keys would be the page's.
        const items_observer = new MutationObserver(() => {
            if (
                element.isConnected &&
                document.activeElement === document.body &&
                // One that is open inside this one sees to its own focus.
                element.querySelector(".popover-menu") === null
            ) {
                focus_popover(element, first_focus(element));
            }
        });
        items_observer.observe(element, {childList: true, subtree: true});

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
            // In a dialog, no scrim is over what is behind the sheet.
            if (element.classList.contains("popover-sheet")) {
                ignore_rest_of_tap();
            }
            close("outside");
        };
        // The anchor may scroll or be redrawn; a popover whose anchor
        // left the page or is out of view closes.
        const on_layout_change = (event: Event): void => {
            // Its own content scrolled.
            if (event.target instanceof Node && element.contains(event.target)) {
                return;
            }
            if (
                !anchor_element(props.anchor).isConnected ||
                is_scrolled_away(props.anchor, event)
            ) {
                props.on_close("outside");
                return;
            }
            place();
        };
        // The popover goes with the dialog it opened in.
        const dialog = element.closest("dialog");
        const on_dialog_close = (event: Event): void => {
            if (event.target === dialog) {
                props.on_close("outside");
            }
        };
        dialog?.addEventListener("close", on_dialog_close);
        const stop_sheet_closing = watch_sheet_closing(element, () => {
            close("outside");
        });
        const end_hotkeys = let_hotkeys_through(element, (opened_view) => {
            if (opened_view) {
                // The focus is the new view's, not the anchor's.
                props.on_close("shortcut");
            } else {
                close("shortcut");
            }
        });
        document.addEventListener("pointerdown", on_pointerdown, {capture: true});
        window.addEventListener("scroll", on_layout_change, {capture: true});
        window.addEventListener("resize", on_layout_change);
        // One that opens together with the popover it is drawn in was
        // placed while that one still grew.
        const outer = holder();
        outer?.addEventListener("animationend", place);
        return () => {
            outer?.removeEventListener("animationend", place);
            items_observer.disconnect();
            stop_sheet_closing();
            end_hotkeys();
            dialog?.removeEventListener("close", on_dialog_close);
            document.removeEventListener("pointerdown", on_pointerdown, true);
            window.removeEventListener("scroll", on_layout_change, true);
            window.removeEventListener("resize", on_layout_change);
            end_popover(element);
            if (element.isConnected) {
                element.hidePopover();
            }
        };
    });

    // As in Zulip's hashchange.ts, such as with the browser's back
    // button, which may open the settings under it.
    on_leave_view(() => {
        props.on_close("outside");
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
            class={["popover-menu page-colors", props.class]}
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
                        ? event.target.closest<HTMLElement>(
                              ".popover-menu-item, .popover-menu-choice, .popover-button, .popover-confirm-accept",
                          )
                        : null;
                if (item !== null && item.dataset["keepOpen"] === undefined) {
                    // A key press on an item clicks without a press.
                    close("item", event.detail === 0);
                }
            }}
        >
            {props.children}
        </div>
    );
}

// The keyboard shortcut at the end of a menu item, such as "Shift R",
// as Zulip's popover_hotkey_hints.
export function MenuHotkey(props: {keys: string}): JSX.Element {
    return (
        <span class="popover-menu-hotkey" aria-hidden="true">
            <For each={props.keys.split(" ")}>{(key) => <kbd>{key}</kbd>}</For>
        </span>
    );
}

export function PopoverMenuItem(props: {
    icon: IconComponent;
    // Text, or text with markup, such as a name in bold.
    label: JSX.Element;
    // The whole name of an item whose label shortens it.
    full_name?: string | undefined;
    on_click?: () => void;
    // A link, such as to a narrow, instead of a button.
    href?: string | undefined;
    danger?: boolean;
    // Shows the item, but does not let the user choose it, and says
    // why in its tooltip.
    disabled_reason?: string | undefined;
    // Leaves the popover open when chosen.
    keep_open?: boolean;
    class?: string;
    // The keyboard shortcut to show, for MenuHotkey.
    hotkey?: string | undefined;
    // More about the item than its label says.
    tooltip?: string | undefined;
}): JSX.Element {
    const classes = (): (string | Record<string, boolean>)[] => [
        "popover-menu-item",
        props.class ?? "",
        {"popover-menu-item-danger": props.danger === true},
    ];
    const content = (): JSX.Element => (
        <>
            {props.icon({class: "popover-menu-item-icon"})}
            <span dir="auto" class="popover-menu-item-label">
                {props.label}
            </span>
            <Show when={props.full_name === undefined ? props.hotkey : undefined}>
                {(hotkey) => <MenuHotkey keys={hotkey()} />}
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
                    aria-label={props.full_name}
                    // Not the disabled attribute, with which some
                    // browsers show no tooltip.
                    aria-disabled={props.disabled_reason === undefined ? undefined : "true"}
                    data-tooltip={props.disabled_reason ?? props.full_name ?? props.tooltip}
                    data-tooltip-hotkey={props.full_name === undefined ? undefined : props.hotkey}
                    data-keep-open={
                        props.keep_open === true || props.disabled_reason !== undefined
                            ? ""
                            : undefined
                    }
                    onClick={() => {
                        if (props.disabled_reason === undefined) {
                            props.on_click?.();
                        }
                    }}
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
