// A tooltip, as the web app's tippy.js tooltips, in the look of
// Frosted's #tip: a small dark label below what it describes. It
// shows after a hover delay, or at once on keyboard focus, and hides
// on a press, on any key, on a scroll that moves what it describes, and
// when the pointer or focus leaves.
// Its content is built each time it shows, so it is never stale.

import type {JSX} from "@solidjs/web";
import {Portal} from "@solidjs/web";
import {For, Show, createSignal, createUniqueId, onCleanup, onSettled} from "solid-js";

import {has_mac_keyboard} from "../compose/compose_textarea.ts";
import {LAYER_SELECTOR} from "../focus_trap.ts";
import {is_keyboard_used, was_tab_pressed} from "../keyboard_used.ts";
import {is_touch_screen, prefers_reduced_motion} from "../layout/media_query.ts";
import {is_page_rtl} from "../layout/page_direction.ts";
import {has_pointer_moved, on_next_pointer_move} from "../pointer_moved.ts";

import type {TooltipPlacement} from "./tooltip_position.ts";
import {compute_tooltip_position, mirrored_side} from "./tooltip_position.ts";

import "./tooltip.css";

// Frosted's #tip shows 380ms after the pointer comes to rest, close
// to the web app's 425ms for interactive elements.
export const TOOLTIP_DELAY_MS = 380;
// As the web app's tippyjs.ts long delay, for tooltips that would get
// in the way if they came at once.
export const LONG_HOVER_DELAY_MS = 750;
// As its extra long delay, for tooltips of what has a visible label.
export const EXTRA_LONG_HOVER_DELAY_MS = 1500;
// Frosted's #tip fades in and out over its transform's 0.15s.
export const TOOLTIP_FADE_MS = 150;

type Shown = {anchor: HTMLElement; at: Date};

export type TooltipController = {
    // Spread onto the element the tooltip describes.
    anchor_props: {
        // Marks what TooltipLayer watches for long presses.
        "data-tooltip-anchor": "";
        onPointerEnter: (event: PointerEvent & {currentTarget: HTMLElement}) => void;
        onPointerLeave: () => void;
        onPointerDown: (event: PointerEvent & {currentTarget: HTMLElement}) => void;
        onFocus: (event: FocusEvent & {currentTarget: HTMLElement}) => void;
        onBlur: () => void;
    };
    // The tooltip's id while it shows, for the anchor's
    // aria-describedby.
    described_by: () => string | undefined;
    show: (anchor: HTMLElement) => void;
    hide: () => void;
    // Renders the tooltip while it shows. Its children get the time
    // it showed, for content such as "Active 5 minutes ago".
    Tooltip: (props: {class?: string; children: (shown_at: Date) => JSX.Element}) => JSX.Element;
};

// The tooltip of the anchor last pressed, for a long press on it,
// which TooltipLayer notices.
let tooltip_under_pointer: {anchor: HTMLElement; show: (anchor: HTMLElement) => void} | undefined;

export function show_pressed_tooltip(anchor: HTMLElement): void {
    if (tooltip_under_pointer?.anchor === anchor) {
        tooltip_under_pointer.show(anchor);
    }
}

// Whether the focus came into a dialog or popover from outside, as when
// it opens. A tooltip would only cover what the user opened.
export function is_opening_focus(event: FocusEvent): boolean {
    const layer = event.target instanceof Element ? event.target.closest(LAYER_SELECTOR) : null;
    return (
        layer !== null &&
        !was_tab_pressed() &&
        !(event.relatedTarget instanceof Node && layer.contains(event.relatedTarget))
    );
}

// Calls back when the pointer that an event is for has moved, and not
// while it is still, as when a press replaced what is under it.
export function after_pointer_move(event: PointerEvent, callback: () => void): () => void {
    if (!has_pointer_moved(event)) {
        return on_next_pointer_move(callback);
    }
    callback();
    return () => undefined;
}

export function create_tooltip(options: {
    placement?: TooltipPlacement;
    delay_ms?: number;
    // The part of the anchor it points at, if not all of it.
    points_at?: (anchor: HTMLElement) => Element | null;
}): TooltipController {
    const id = createUniqueId();
    const [shown, set_shown] = createSignal<Shown | undefined>(undefined);
    const [closing, set_closing] = createSignal(false);
    let timer: ReturnType<typeof setTimeout> | undefined;
    let close_timer: ReturnType<typeof setTimeout> | undefined;
    let stop_waiting: (() => void) | undefined;

    function stop_closing(): void {
        clearTimeout(close_timer);
        close_timer = undefined;
        set_closing(false);
    }
    function show(anchor: HTMLElement): void {
        clearTimeout(timer);
        stop_closing();
        set_shown({anchor, at: new Date()});
    }
    function show_after_delay(anchor: HTMLElement): void {
        clearTimeout(timer);
        const delay = options.delay_ms ?? TOOLTIP_DELAY_MS;
        if (delay === 0) {
            show(anchor);
            return;
        }
        timer = setTimeout(() => {
            show(anchor);
        }, delay);
    }
    function remove(): void {
        stop_closing();
        set_shown(undefined);
    }
    function hide(): void {
        clearTimeout(timer);
        stop_waiting?.();
        if (close_timer !== undefined) {
            return;
        }
        // As Frosted's #tip, it fades out where it was. One that was
        // asked for just now, as when a dialog moves the focus on from
        // its close button, isn't drawn yet and must not appear.
        if (shown() === undefined || prefers_reduced_motion()) {
            remove();
            return;
        }
        set_closing(true);
        close_timer = setTimeout(remove, TOOLTIP_FADE_MS);
    }
    onCleanup(() => {
        clearTimeout(timer);
        clearTimeout(close_timer);
        stop_waiting?.();
    });

    function Tooltip(props: {
        class?: string;
        children: (shown_at: Date) => JSX.Element;
    }): JSX.Element {
        return (
            <Show when={shown()} keyed>
                {({anchor, at}) => {
                    // Only a scroll that moves the anchor, so that the
                    // feed's own scrolling leaves a navbar tooltip.
                    function on_scroll(event: Event): void {
                        const target = event.target;
                        if (!(target instanceof Node) || target.contains(anchor)) {
                            hide();
                        }
                    }
                    let observer: ResizeObserver | undefined;
                    let show_timer: ReturnType<typeof setTimeout> | undefined;
                    onSettled(() => {
                        window.addEventListener("scroll", on_scroll, {
                            capture: true,
                            passive: true,
                        });
                        document.addEventListener("keydown", hide, {capture: true});
                        return () => {
                            window.removeEventListener("scroll", on_scroll, true);
                            document.removeEventListener("keydown", hide, true);
                            clearTimeout(show_timer);
                            observer?.disconnect();
                        };
                    });
                    function place(tooltip: HTMLElement): void {
                        if (!tooltip.isConnected || closing()) {
                            return;
                        }
                        // Measured at the window's corner, so its width
                        // is not squeezed by where it last was.
                        tooltip.style.left = "0px";
                        tooltip.style.top = "0px";
                        const placement = options.placement ?? "bottom";
                        const {left, top, side} = compute_tooltip_position(
                            (options.points_at?.(anchor) ?? anchor).getBoundingClientRect(),
                            {width: tooltip.offsetWidth, height: tooltip.offsetHeight},
                            {width: window.innerWidth, height: window.innerHeight},
                            is_page_rtl() ? mirrored_side[placement] : placement,
                        );
                        tooltip.style.left = `${left}px`;
                        tooltip.style.top = `${top}px`;
                        tooltip.dataset["side"] = side;
                    }
                    return (
                        <Portal>
                            <div
                                ref={(tooltip) => {
                                    // A menu that closes gives the focus
                                    // back to its button before it is done
                                    // hiding, and the browser refuses to
                                    // show another popover until then.
                                    show_timer = setTimeout(() => {
                                        // In the top layer, so it shows
                                        // over modal dialogs too.
                                        if (
                                            tooltip.isConnected &&
                                            typeof tooltip.showPopover === "function"
                                        ) {
                                            tooltip.showPopover();
                                        }
                                        place(tooltip);
                                    }, 0);
                                    // Content that updates live can
                                    // change the tooltip's size.
                                    if (typeof ResizeObserver !== "undefined") {
                                        observer = new ResizeObserver(() => {
                                            place(tooltip);
                                        });
                                        observer.observe(tooltip);
                                    }
                                }}
                                id={id}
                                class={["tooltip", props.class, {"tooltip-closing": closing()}]}
                                role="tooltip"
                                popover="manual"
                            >
                                {props.children(at)}
                            </div>
                        </Portal>
                    );
                }}
            </Show>
        );
    }

    return {
        anchor_props: {
            "data-tooltip-anchor": "",
            onPointerEnter(event) {
                // A tap opens what was tapped, without a tooltip.
                if (event.pointerType === "touch") {
                    return;
                }
                const anchor = event.currentTarget;
                stop_waiting = after_pointer_move(event, () => {
                    show_after_delay(anchor);
                });
            },
            onPointerLeave: hide,
            onPointerDown(event) {
                hide();
                tooltip_under_pointer = {anchor: event.currentTarget, show};
            },
            onFocus(event) {
                // The browser also marks focus that the app moves by
                // itself, as into a dialog that a link has opened.
                if (
                    event.currentTarget.matches(":focus-visible") &&
                    is_keyboard_used() &&
                    !is_opening_focus(event) &&
                    !is_touch_screen()
                ) {
                    show(event.currentTarget);
                }
            },
            onBlur: hide,
        },
        described_by: () => (shown() === undefined || closing() ? undefined : id),
        show,
        hide,
        Tooltip,
    };
}

// As the web app's adjust_mac_hotkey_hints, a Mac keyboard's names for
// the keys in a tooltip's hotkey hint.
const mac_keys = new Map([
    ["Backspace", "Delete"],
    ["Enter", "Return"],
    ["Ctrl", "⌘"],
    ["Alt", "⌥"],
]);

export function tooltip_hotkey_label(key: string, is_mac: boolean): string {
    return is_mac ? (mac_keys.get(key) ?? key) : key;
}

// The keys of a hotkey hint, as the web app's tooltip_hotkey_hints,
// each in a Frosted .kbd chip.
export function TooltipHotkeys(props: {keys: readonly string[]}): JSX.Element {
    const is_mac = has_mac_keyboard();
    return (
        <span class="tooltip-hotkeys">
            <For each={props.keys}>
                {(key) => <kbd class="tooltip-hotkey">{tooltip_hotkey_label(key, is_mac)}</kbd>}
            </For>
        </span>
    );
}

// A line under the tooltip's text, as the web app's
// tooltip-inner-content.
export function TooltipNote(props: {children: JSX.Element}): JSX.Element {
    return <span class="tooltip-note">{props.children}</span>;
}
