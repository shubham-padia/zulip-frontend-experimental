// Scrolls the compose box's toolbar where its buttons do not all fit,
// with an arrow at each end that has more, as zulip/zulip's
// formatting-control-scroller-button in compose_ui.ts and
// click_handlers.ts (Apache-2.0).

import type {JSX} from "@solidjs/web";
import {createSignal, onSettled} from "solid-js";

import {$t} from "../i18n.ts";
import {ChevronLeftIcon, ChevronRightIcon} from "../icons.tsx";

// Ends nearer than this count as reached.
const END_THRESHOLD_PX = 4;
// Also how much of the buttons an arrow covers.
const ARROW_WIDTH_PX = 28;

export function ToolbarScroller(props: {
    // Gives the element that scrolls, with the toolbar's buttons.
    children: (options: {
        ref: (element: HTMLDivElement) => void;
        on_scroll: () => void;
    }) => JSX.Element;
}): JSX.Element {
    let bar: HTMLDivElement | undefined;
    // How much of each end is hidden, for its arrow: 0 where there is
    // nothing more to scroll to.
    const [covered, set_covered] = createSignal({start: 0, end: 0});

    // An arrow covers whole buttons, so that none looks cut.
    function covered_by_arrow(element: HTMLElement, end: "left" | "right"): number {
        const bar_rect = element.getBoundingClientRect();
        let width = ARROW_WIDTH_PX;
        const parts = element.querySelectorAll(".compose-toolbar-button, .compose-toolbar-divider");
        for (const child of parts) {
            const rect = child.getBoundingClientRect();
            const [near, far] =
                end === "left"
                    ? [rect.left - bar_rect.left, rect.right - bar_rect.left]
                    : [bar_rect.right - rect.right, bar_rect.right - rect.left];
            if (near < ARROW_WIDTH_PX && far > ARROW_WIDTH_PX) {
                width = far;
            }
        }
        return Math.ceil(width);
    }

    function update(): void {
        if (bar === undefined) {
            return;
        }
        // scrollLeft counts down from 0 in a right-to-left page.
        const scrolled = Math.abs(bar.scrollLeft);
        const scrollable = bar.scrollWidth - bar.clientWidth;
        const is_rtl = getComputedStyle(bar).direction === "rtl";
        const next = {
            start:
                scrolled > END_THRESHOLD_PX ? covered_by_arrow(bar, is_rtl ? "right" : "left") : 0,
            end:
                scrolled < scrollable - END_THRESHOLD_PX
                    ? covered_by_arrow(bar, is_rtl ? "left" : "right")
                    : 0,
        };
        if (next.start !== covered().start || next.end !== covered().end) {
            set_covered(next);
        }
    }

    onSettled(() => {
        if (bar === undefined || typeof ResizeObserver === "undefined") {
            return undefined;
        }
        const observer = new ResizeObserver(() => {
            requestAnimationFrame(update);
        });
        observer.observe(bar);
        return () => {
            observer.disconnect();
        };
    });

    // As the web app, most of the width that the arrows leave free.
    function scroll(direction: 1 | -1): void {
        if (bar === undefined) {
            return;
        }
        const is_rtl = getComputedStyle(bar).direction === "rtl";
        const distance = 0.8 * (bar.clientWidth - 2 * ARROW_WIDTH_PX);
        bar.scrollBy({left: direction * (is_rtl ? -distance : distance)});
    }

    // The arrows are for the pointer: moving through the buttons with
    // the keyboard scrolls to them.
    return (
        <div
            class="compose-toolbar-scroller"
            style={{
                "--toolbar-covered-start": `${covered().start}px`,
                "--toolbar-covered-end": `${covered().end}px`,
            }}
            // The text keeps the focus.
            onMouseDown={(event) => {
                if (
                    event.target instanceof Element &&
                    event.target.closest(".compose-toolbar-scroll-button") !== null
                ) {
                    event.preventDefault();
                }
            }}
        >
            {props.children({
                ref(element) {
                    bar = element;
                },
                on_scroll: update,
            })}
            <button
                type="button"
                class="compose-toolbar-scroll-button compose-toolbar-scroll-backward"
                tabindex="-1"
                hidden={covered().start === 0}
                aria-label={$t({defaultMessage: "Scroll backward"})}
                onClick={() => {
                    scroll(-1);
                }}
            >
                <ChevronLeftIcon class="compose-toolbar-icon" />
            </button>
            <button
                type="button"
                class="compose-toolbar-scroll-button compose-toolbar-scroll-forward"
                tabindex="-1"
                hidden={covered().end === 0}
                aria-label={$t({defaultMessage: "Scroll forward"})}
                onClick={() => {
                    scroll(1);
                }}
            >
                <ChevronRightIcon class="compose-toolbar-icon" />
            </button>
        </div>
    );
}
