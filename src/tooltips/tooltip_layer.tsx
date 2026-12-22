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
// holds, enlarged above the text, after a longer delay.
// data-tooltip-delay="extra-long" is for large or often passed
// controls, whose tooltip would get in the way. The text is read from
// the element while the tooltip shows, so a control that changes its
// label updates its tooltip.
//
// On a touch screen, which has no hover, a long press shows it until
// the finger lifts, as in the web app.

import type {JSX} from "@solidjs/web";
import {Show, createSignal, onCleanup, onSettled} from "solid-js";

import {watch_long_press} from "../long_press.ts";

import {
    EXTRA_LONG_HOVER_DELAY_MS,
    LONG_HOVER_DELAY_MS,
    TOOLTIP_DELAY_MS,
    TooltipHotkeys,
    TooltipNote,
    create_tooltip,
    show_pressed_tooltip,
} from "./tooltip.tsx";

const anchor_selector = "[data-tooltip]";
// A long press on these does what the browser does with it, such as
// to open a link in a new tab. On a message, it opens the message's
// menu, except on the message's buttons.
const no_long_press_selector =
    "a, input, textarea, summary, img, video, .message-row :is([data-tooltip], [data-tooltip-anchor]):not(button)";

export function tooltip_anchor(target: EventTarget | null): HTMLElement | undefined {
    if (!(target instanceof Element)) {
        return undefined;
    }
    const anchor = target.closest<HTMLElement>(anchor_selector);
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

function tooltip_emoji_url(anchor: HTMLElement): string | undefined {
    if (anchor.dataset["tooltipEmoji"] === undefined) {
        return undefined;
    }
    const image = anchor instanceof HTMLImageElement ? anchor : anchor.querySelector("img");
    return image?.src;
}

function has_extra_long_delay(anchor: HTMLElement): boolean {
    return anchor.dataset["tooltipDelay"] === "extra-long";
}

function hover_delay_ms(anchor: HTMLElement): number {
    if (has_extra_long_delay(anchor)) {
        return EXTRA_LONG_HOVER_DELAY_MS;
    }
    return anchor.dataset["tooltipEmoji"] === undefined ? TOOLTIP_DELAY_MS : LONG_HOVER_DELAY_MS;
}

export function TooltipLayer(): JSX.Element {
    const tooltip = create_tooltip({placement: "bottom"});
    const [label, set_label] = createSignal("");
    const [note, set_note] = createSignal("");
    const [emoji_url, set_emoji_url] = createSignal<string | undefined>(undefined);
    const [hotkeys, set_hotkeys] = createSignal<string[]>([]);
    // The element under the pointer, whose tooltip shows or waits.
    let hovered: HTMLElement | undefined;
    // The element whose tooltip shows.
    let current: HTMLElement | undefined;
    // The element whose tooltip shows after a delay.
    let waiting: HTMLElement | undefined;
    let observer: MutationObserver | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;

    function read(anchor: HTMLElement): void {
        set_label(anchor.dataset["tooltip"] ?? "");
        set_note(anchor.dataset["tooltipNote"] ?? "");
        set_emoji_url(tooltip_emoji_url(anchor));
        set_hotkeys(tooltip_hotkeys(anchor));
    }

    function hide(): void {
        clearTimeout(timer);
        tooltip.hide();
        current = undefined;
        waiting = undefined;
        observer?.disconnect();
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
        waiting = undefined;
        current = anchor;
        read(anchor);
        watch(anchor);
        tooltip.show(anchor);
    }

    function show_later(anchor: HTMLElement): void {
        waiting = anchor;
        timer = setTimeout(() => {
            show(anchor);
        }, hover_delay_ms(anchor));
    }

    function on_pointer_over(event: PointerEvent): void {
        const anchor = event.pointerType === "touch" ? undefined : tooltip_anchor(event.target);
        if (anchor === hovered) {
            return;
        }
        hovered = anchor;
        hide();
        if (anchor !== undefined) {
            show_later(anchor);
        }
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
        hide();
    }

    function on_focus_in(event: FocusEvent): void {
        const anchor = tooltip_anchor(event.target);
        if (
            anchor !== undefined &&
            event.target instanceof Element &&
            event.target.matches(":focus-visible")
        ) {
            if (has_extra_long_delay(anchor)) {
                hide();
                show_later(anchor);
            } else {
                show(anchor);
            }
        } else if (current !== undefined && current !== hovered) {
            hide();
        }
    }

    function on_focus_out(event: FocusEvent): void {
        const anchor = current ?? waiting;
        if (anchor !== undefined && anchor !== hovered && event.target === anchor) {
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
        document.removeEventListener("focusin", on_focus_in);
        document.removeEventListener("focusout", on_focus_out);
        clearTimeout(timer);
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
