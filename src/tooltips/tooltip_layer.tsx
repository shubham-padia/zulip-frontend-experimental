// One tooltip for every element with a data-tooltip attribute, as
// Frosted's single #tip for its [data-tip] controls and the web app's
// delegated tippy.js tooltips. Controls name their tooltip in markup
// in place of the browser's own title tooltip, which cannot be styled:
//
//     <button aria-label="Reply" data-tooltip="Reply" data-tooltip-hotkey="R">
//
// data-tooltip-hotkey lists the keys of the hint, separated by spaces,
// as "Ctrl Enter". data-tooltip-note is a second line, in italics.
// data-tooltip-emoji shows the emoji image that the element is or
// holds, enlarged above the text. data-tooltip-placement is the side it
// shows on, if not below. data-tooltip-truncated is for a name,
// which only shows a tooltip where it is cut off. These two, and what
// has data-tooltip-slow, wait longer. The text is
// read from the element while the tooltip shows, so a control that
// changes its label updates its tooltip.
//
// On a touch screen, which has no hover, a long press shows it until
// the finger lifts, as in the web app.

import type {JSX} from "@solidjs/web";
import {Show, createSignal, onCleanup, onSettled} from "solid-js";

import {was_focus_moved_by_key} from "../keyboard_used.ts";
import {is_touch_screen} from "../layout/media_query.ts";
import {watch_long_press} from "../long_press.ts";
import {on_next_pointer_move} from "../pointer_moved.ts";

import {
    LONG_HOVER_DELAY_MS,
    TOOLTIP_DELAY_MS,
    TooltipHotkeys,
    TooltipNote,
    after_pointer_move,
    create_tooltip,
    show_pressed_tooltip,
} from "./tooltip.tsx";
import type {TooltipPlacement} from "./tooltip_position.ts";

// How long after a tooltip hides the next control shows its own at
// once, as the pointer moves along a toolbar.
export const TOOLTIP_WARM_MS = 300;

const anchor_selector = "[data-tooltip]";
const slow_selector = "[data-tooltip-emoji], [data-tooltip-truncated], [data-tooltip-slow]";
// A long press on these does what the browser does with it, such as
// to open a link in a new tab. On a message, it opens the message's
// menu, except on the message's buttons.
const no_long_press_selector =
    "a, input, textarea, summary, img, video, .message-row :is([data-tooltip], [data-tooltip-anchor]):not(button)";

function is_whole(element: Element): boolean {
    return (
        element.hasAttribute("data-tooltip-truncated") && element.scrollWidth <= element.clientWidth
    );
}

export function tooltip_anchor(target: EventTarget | null): HTMLElement | undefined {
    if (!(target instanceof Element)) {
        return undefined;
    }
    let anchor = target.closest<HTMLElement>(anchor_selector);
    while (anchor !== null && is_whole(anchor)) {
        anchor = anchor.parentElement?.closest<HTMLElement>(anchor_selector) ?? null;
    }
    // As the web app, no tooltip for a control whose menu is open.
    if (
        anchor === null ||
        (anchor.dataset["tooltip"] ?? "") === "" ||
        (anchor.hasAttribute("aria-haspopup") && anchor.getAttribute("aria-expanded") === "true")
    ) {
        return undefined;
    }
    return anchor;
}

export function tooltip_hotkeys(anchor: HTMLElement): string[] {
    return (anchor.dataset["tooltipHotkey"] ?? "").split(" ").filter((key) => key !== "");
}

function tooltip_placement(anchor: HTMLElement | undefined): TooltipPlacement {
    const placement = anchor?.dataset["tooltipPlacement"];
    switch (placement) {
        case "top":
        case "left":
        case "right":
            return placement;
        default:
            return "bottom";
    }
}

function tooltip_emoji_url(anchor: HTMLElement): string | undefined {
    if (anchor.dataset["tooltipEmoji"] === undefined) {
        return undefined;
    }
    const image = anchor instanceof HTMLImageElement ? anchor : anchor.querySelector("img");
    return image?.src;
}

export function TooltipLayer(): JSX.Element {
    const tooltip = create_tooltip({
        get placement() {
            return tooltip_placement(current);
        },
    });
    const [label, set_label] = createSignal("");
    const [note, set_note] = createSignal("");
    const [emoji_url, set_emoji_url] = createSignal<string | undefined>(undefined);
    const [hotkeys, set_hotkeys] = createSignal<string[]>([]);
    // The element under the pointer, whose tooltip shows or waits.
    let hovered: HTMLElement | undefined;
    // The element whose tooltip shows.
    let current: HTMLElement | undefined;
    // Where it was then.
    let shown_at: DOMRect | undefined;
    let observer: MutationObserver | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stop_waiting: (() => void) | undefined;
    // When the pointer last left a control whose tooltip showed.
    let left_at = -Infinity;

    function read(anchor: HTMLElement): void {
        set_label(anchor.dataset["tooltip"] ?? "");
        set_note(anchor.dataset["tooltipNote"] ?? "");
        set_emoji_url(tooltip_emoji_url(anchor));
        set_hotkeys(tooltip_hotkeys(anchor));
    }

    function hide(): void {
        clearTimeout(timer);
        stop_waiting?.();
        tooltip.hide();
        current = undefined;
        observer?.disconnect();
    }

    // Moves the tooltip along with a control that a change of the page has
    // moved, such as a new message above it.
    function follow(anchor: HTMLElement): void {
        const {left, top} = anchor.getBoundingClientRect();
        if (left !== shown_at?.left || top !== shown_at.top) {
            show(anchor);
        }
    }

    function watch(anchor: HTMLElement): void {
        observer?.disconnect();
        if (typeof MutationObserver === "undefined") {
            return;
        }
        observer = new MutationObserver(() => {
            if (current === undefined) {
                return;
            }
            if (tooltip_anchor(current) !== current || !current.isConnected) {
                hide();
                return;
            }
            read(current);
            follow(current);
        });
        observer.observe(anchor, {
            attributes: true,
            attributeFilter: [
                "data-tooltip",
                "data-tooltip-note",
                "data-tooltip-hotkey",
                "aria-expanded",
            ],
        });
        // The element may leave the page under a still pointer.
        observer.observe(document.body, {childList: true, subtree: true});
    }

    function show(anchor: HTMLElement): void {
        clearTimeout(timer);
        current = anchor;
        shown_at = anchor.getBoundingClientRect();
        read(anchor);
        watch(anchor);
        tooltip.show(anchor);
    }

    function on_pointer_over(event: PointerEvent): void {
        const anchor = event.pointerType === "touch" ? undefined : tooltip_anchor(event.target);
        if (anchor === hovered) {
            return;
        }
        hovered = anchor;
        if (current !== undefined) {
            left_at = Date.now();
        }
        hide();
        if (anchor !== undefined) {
            stop_waiting = after_pointer_move(event, () => {
                show_hovered(anchor);
            });
        }
    }

    function show_hovered(anchor: HTMLElement): void {
        const is_slow = anchor.matches(slow_selector);
        if (!is_slow && Date.now() - left_at < TOOLTIP_WARM_MS) {
            show(anchor);
            return;
        }
        timer = setTimeout(
            () => {
                show(anchor);
            },
            is_slow ? LONG_HOVER_DELAY_MS : TOOLTIP_DELAY_MS,
        );
    }

    function on_pointer_out(event: PointerEvent): void {
        // The pointer left the window.
        if (event.relatedTarget === null) {
            hovered = undefined;
            hide();
        }
    }

    // A press dismisses the tooltip until the pointer leaves the
    // element, as the hover delay starts only on entering one.
    function on_pointer_down(): void {
        left_at = -Infinity;
        hide();
    }

    function on_focus_in(event: FocusEvent): void {
        const anchor = tooltip_anchor(event.target);
        if (
            anchor !== undefined &&
            // There, a tooltip would only cover what a tap opened.
            !is_touch_screen() &&
            event.target instanceof Element &&
            event.target.matches(":focus-visible") &&
            // Where the app moves the focus, as when something opens or
            // closes, it would only cover what the user wants to see.
            was_focus_moved_by_key()
        ) {
            show(anchor);
            // The pointer's own place matters again once it moves.
            stop_waiting?.();
            stop_waiting = on_next_pointer_move(hide);
        } else if (current !== undefined && current !== hovered) {
            hide();
        }
    }

    function on_focus_out(event: FocusEvent): void {
        if (current !== undefined && current !== hovered && event.target === current) {
            hide();
        }
    }

    let shown_by_touch = false;
    function on_long_press(target: HTMLElement): void {
        const anchor = tooltip_anchor(target);
        if (anchor === target) {
            shown_by_touch = true;
            show(anchor);
        } else {
            // One made with create_tooltip, which hides by itself as
            // the finger leaves.
            show_pressed_tooltip(target);
        }
    }

    function on_pointer_end(): void {
        if (shown_by_touch) {
            shown_by_touch = false;
            hide();
        }
    }

    onSettled(() => {
        document.addEventListener("pointerup", on_pointer_end, {capture: true});
        document.addEventListener("pointercancel", on_pointer_end, {capture: true});
        document.addEventListener("pointerover", on_pointer_over, {capture: true});
        document.addEventListener("pointerout", on_pointer_out, {capture: true});
        document.addEventListener("pointerdown", on_pointer_down, {capture: true});
        document.addEventListener("keydown", hide, {capture: true});
        document.addEventListener("focusin", on_focus_in);
        document.addEventListener("focusout", on_focus_out);
        return watch_long_press(
            document.documentElement,
            `${anchor_selector}, [data-tooltip-anchor]`,
            on_long_press,
            no_long_press_selector,
        );
    });
    onCleanup(() => {
        document.removeEventListener("pointerup", on_pointer_end, true);
        document.removeEventListener("pointercancel", on_pointer_end, true);
        document.removeEventListener("pointerover", on_pointer_over, true);
        document.removeEventListener("pointerout", on_pointer_out, true);
        document.removeEventListener("pointerdown", on_pointer_down, true);
        document.removeEventListener("keydown", hide, true);
        document.removeEventListener("focusin", on_focus_in);
        document.removeEventListener("focusout", on_focus_out);
        clearTimeout(timer);
        stop_waiting?.();
        observer?.disconnect();
    });

    return (
        <tooltip.Tooltip>
            {() => (
                <>
                    <Show when={emoji_url()}>
                        {(url) => <img class="tooltip-emoji" src={url()} alt="" />}
                    </Show>
                    {label()}
                    <Show when={hotkeys().length > 0}>
                        <TooltipHotkeys keys={hotkeys()} />
                    </Show>
                    <Show when={note() !== ""}>
                        <TooltipNote>{note()}</TooltipNote>
                    </Show>
                </>
            )}
        </tooltip.Tooltip>
    );
}
