// A tooltip, as the web app's tippy.js tooltips, in the look of
// Frosted's #tip: a small dark label beside what it describes. It
// shows after a hover delay, or at once on keyboard focus, and hides
// on a press, on Esc, on scroll, and when the pointer or focus leaves.
// Its content is built each time it shows, so it is never stale.

import type {JSX} from "@solidjs/web";
import {Portal} from "@solidjs/web";
import {Show, createSignal, createUniqueId, onCleanup} from "solid-js";

import type {TooltipPlacement} from "./tooltip_position.ts";
import {compute_tooltip_position} from "./tooltip_position.ts";
import "./tooltip.css";

// As the web app's tippyjs.ts delays.
export const INSTANT_HOVER_DELAY_MS = 100;
export const LONG_HOVER_DELAY_MS = 750;
// Frosted's delay for the message feed's controls, close to the web
// app's 425ms for interactive elements.
export const FEED_HOVER_DELAY_MS = 380;

type Shown = {anchor: HTMLElement; at: Date};

export type TooltipController = {
    // Spread onto the element the tooltip describes.
    anchor_props: {
        onPointerEnter: (event: PointerEvent & {currentTarget: HTMLElement}) => void;
        onPointerLeave: () => void;
        onPointerDown: () => void;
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

export function create_tooltip(options: {
    placement: TooltipPlacement;
    delay_ms?: number;
}): TooltipController {
    const id = createUniqueId();
    const [shown, set_shown] = createSignal<Shown | undefined>(undefined);
    let timer: ReturnType<typeof setTimeout> | undefined;

    function show(anchor: HTMLElement): void {
        clearTimeout(timer);
        set_shown({anchor, at: new Date()});
    }
    function hide(): void {
        clearTimeout(timer);
        set_shown(undefined);
    }
    onCleanup(hide);

    function on_key_down(event: KeyboardEvent): void {
        // Esc dismisses the tooltip, but stays with the hotkeys, which
        // may also use it.
        if (event.key === "Escape") {
            hide();
        }
    }

    function Tooltip(props: {
        class?: string;
        children: (shown_at: Date) => JSX.Element;
    }): JSX.Element {
        return (
            <Show when={shown()} keyed>
                {({anchor, at}) => {
                    window.addEventListener("scroll", hide, {capture: true, passive: true});
                    document.addEventListener("keydown", on_key_down, {capture: true});
                    let observer: ResizeObserver | undefined;
                    onCleanup(() => {
                        window.removeEventListener("scroll", hide, true);
                        document.removeEventListener("keydown", on_key_down, true);
                        observer?.disconnect();
                    });
                    function place(tooltip: HTMLElement): void {
                        if (!tooltip.isConnected) {
                            return;
                        }
                        const {left, top, side} = compute_tooltip_position(
                            anchor.getBoundingClientRect(),
                            {width: tooltip.offsetWidth, height: tooltip.offsetHeight},
                            {width: window.innerWidth, height: window.innerHeight},
                            options.placement,
                        );
                        tooltip.style.left = `${left}px`;
                        tooltip.style.top = `${top}px`;
                        tooltip.dataset["side"] = side;
                    }
                    return (
                        <Portal>
                            <div
                                ref={(tooltip) => {
                                    queueMicrotask(() => {
                                        place(tooltip);
                                    });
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
                                class={["tooltip", props.class]}
                                role="tooltip"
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
            onPointerEnter(event) {
                // As the web app, no tooltips on touch: a tap opens
                // what was tapped.
                if (event.pointerType === "touch") {
                    return;
                }
                const anchor = event.currentTarget;
                clearTimeout(timer);
                const delay = options.delay_ms ?? INSTANT_HOVER_DELAY_MS;
                if (delay === 0) {
                    show(anchor);
                    return;
                }
                timer = setTimeout(() => {
                    show(anchor);
                }, delay);
            },
            onPointerLeave: hide,
            onPointerDown: hide,
            onFocus(event) {
                if (event.currentTarget.matches(":focus-visible")) {
                    show(event.currentTarget);
                }
            },
            onBlur: hide,
        },
        described_by: () => (shown() === undefined ? undefined : id),
        show,
        hide,
        Tooltip,
    };
}
