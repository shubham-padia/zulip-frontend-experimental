// A tooltip for a control in the feed, as the web app's tippy.js
// tooltips and Frosted's #tip: a small dark label below the control,
// shown after a short hover or at once on keyboard focus, and hidden
// on a press, when the pointer or focus leaves, or on scroll.

import "./hover_tooltip.css";

import type {JSX} from "@solidjs/web";
import {Portal} from "@solidjs/web";
import {Show, createSignal, onCleanup} from "solid-js";

// Frosted's hover delay, close to the web app's 425ms for
// interactive elements.
const HOVER_DELAY_MS = 380;
const GAP_PX = 6;
const EDGE_PX = 6;

// Below the anchor and centered on it, kept inside the window, or
// above it when it does not fit below.
export function tooltip_position(
    anchor: {left: number; top: number; width: number; bottom: number},
    size: {width: number; height: number},
    viewport: {width: number; height: number},
): {left: number; top: number} {
    const centered = anchor.left + anchor.width / 2 - size.width / 2;
    const left = Math.max(EDGE_PX, Math.min(centered, viewport.width - size.width - EDGE_PX));
    const below = anchor.bottom + GAP_PX;
    const top =
        below + size.height > viewport.height - EDGE_PX ? anchor.top - GAP_PX - size.height : below;
    return {left, top};
}

export type HoverTooltip = {
    // Spread onto the control the tooltip describes.
    anchor_props: {
        onPointerEnter: (event: PointerEvent & {currentTarget: HTMLElement}) => void;
        onPointerLeave: () => void;
        onPointerDown: () => void;
        onFocus: (event: FocusEvent & {currentTarget: HTMLElement}) => void;
        onBlur: () => void;
    };
    Tooltip: (props: {children: JSX.Element}) => JSX.Element;
};

export function create_hover_tooltip(): HoverTooltip {
    const [anchor, set_anchor] = createSignal<HTMLElement | undefined>(undefined);
    let timer: ReturnType<typeof setTimeout> | undefined;

    function hide(): void {
        clearTimeout(timer);
        set_anchor(undefined);
    }
    onCleanup(hide);

    function Tooltip(props: {children: JSX.Element}): JSX.Element {
        return (
            <Show when={anchor()}>
                {(element) => {
                    const anchor_element = element();
                    window.addEventListener("scroll", hide, {capture: true, passive: true});
                    onCleanup(() => {
                        window.removeEventListener("scroll", hide, true);
                    });
                    return (
                        <Portal>
                            <div
                                ref={(tooltip) => {
                                    queueMicrotask(() => {
                                        if (!tooltip.isConnected) {
                                            return;
                                        }
                                        const {left, top} = tooltip_position(
                                            anchor_element.getBoundingClientRect(),
                                            {
                                                width: tooltip.offsetWidth,
                                                height: tooltip.offsetHeight,
                                            },
                                            {width: window.innerWidth, height: window.innerHeight},
                                        );
                                        tooltip.style.left = `${left}px`;
                                        tooltip.style.top = `${top}px`;
                                    });
                                }}
                                class="hover-tooltip"
                                role="tooltip"
                            >
                                {props.children}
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
                const element = event.currentTarget;
                clearTimeout(timer);
                timer = setTimeout(() => {
                    set_anchor(element);
                }, HOVER_DELAY_MS);
            },
            onPointerLeave: hide,
            onPointerDown: hide,
            onFocus(event) {
                if (event.currentTarget.matches(":focus-visible")) {
                    clearTimeout(timer);
                    set_anchor(event.currentTarget);
                }
            },
            onBlur: hide,
        },
        Tooltip,
    };
}
