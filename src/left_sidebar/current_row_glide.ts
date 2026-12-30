// The current row is marked by a chip that glides from row to row
// as the view changes. It appears in place the first time.

import {createEffect, onSettled} from "solid-js";

import {narrow_place} from "../narrow_place.ts";
import type {Narrow} from "../narrow_url.ts";
import {use_app} from "../state/app_context.ts";
import {narrow_key} from "../state/narrow_key.ts";

import {place_open_channel_paper} from "./open_channel_paper.ts";

function reveal(element: Element, container: Element): void {
    const rect = element.getBoundingClientRect();
    const container_rect = container.getBoundingClientRect();
    // The headings that stay at the top cover what is below them.
    const covered_px = Number.parseFloat(getComputedStyle(container).scrollPaddingTop) || 0;
    if (rect.top < container_rect.top + covered_px || rect.bottom > container_rect.bottom) {
        element.scrollIntoView({block: "nearest"});
    }
}

// Where the row is in the scrolled list, once the sections, which
// slide in as the app opens, are in place.
function row_offset(row: HTMLElement, container: HTMLElement): number {
    let top = 0;
    let element: Element | null = row;
    while (element instanceof HTMLElement && element !== container) {
        top += element.offsetTop;
        element = element.offsetParent;
    }
    return top;
}

export function use_current_row_glide(options: {
    view: () => {narrow: Narrow | undefined; hash: string};
    get_scroller: () => HTMLElement | undefined;
    // The chip.
    get_glide: () => HTMLElement | undefined;
    // What the scroller scrolls.
    get_content: () => HTMLElement | undefined;
}): {place_glide: (reveal_row: boolean) => void} {
    const {state} = use_app();

    function place_glide(reveal_row: boolean): void {
        const scroller = options.get_scroller();
        const glide = options.get_glide();
        if (scroller === undefined || glide === undefined) {
            return;
        }
        place_open_channel_paper(scroller);
        const row = scroller.querySelector<HTMLElement>(".left-sidebar-row[aria-current='page']");
        if (row === null || row.closest("[hidden]") !== null) {
            glide.classList.remove("left-sidebar-glide-visible");
            return;
        }
        glide.classList.toggle(
            "left-sidebar-glide-instant",
            !glide.classList.contains("left-sidebar-glide-visible"),
        );
        glide.classList.toggle(
            "left-sidebar-glide-on-paper",
            row.closest(".channel-item-open") !== null,
        );
        glide.style.transform = `translateY(${row_offset(row, scroller)}px)`;
        glide.style.height = `${row.offsetHeight}px`;
        glide.classList.add("left-sidebar-glide-visible");
        if (reveal_row) {
            reveal(row, scroller);
        }
    }
    // As the web app's scroll_stream_into_view, a channel the user goes
    // to shows with the topics below it.
    function reveal_channel(): void {
        const scroller = options.get_scroller();
        const channel = scroller
            ?.querySelector(".left-sidebar-row[aria-current='page']")
            ?.closest(".channel-item");
        if (scroller !== undefined && channel !== null && channel !== undefined) {
            reveal(channel, scroller);
        }
    }
    createEffect(
        () => {
            const view = options.view();
            const channel_id = narrow_place(view.narrow).channel_id;
            return {
                // By value, as the effect also runs when the channel
                // gets a topic.
                view_key: view.narrow === undefined ? view.hash : narrow_key(view.narrow),
                channel_id,
                has_topics: channel_id !== undefined && (state.topics[channel_id] ?? []).length > 0,
            };
        },
        ({view_key, channel_id, has_topics}, previous) => {
            const reveals_channel =
                channel_id !== previous?.channel_id || has_topics !== previous?.has_topics;
            requestAnimationFrame(() => {
                if (reveals_channel) {
                    reveal_channel();
                }
                // The user may have scrolled away from the current row.
                place_glide(reveals_channel || view_key !== previous?.view_key);
            });
        },
    );
    // As in Zulip, pinning a channel, which moves the channels, keeps
    // the current one in view.
    createEffect(
        () => Object.values(state.channels).filter((channel) => channel.pin_to_top).length,
        (pinned_count, previous) => {
            if (previous !== undefined && pinned_count > previous) {
                requestAnimationFrame(reveal_channel);
            }
        },
    );
    onSettled(() => {
        // Rows also move without the view changing, such as when a
        // section collapses or the filter changes. Placing the chip in
        // the next frame does it once for all that changes, and avoids
        // the "ResizeObserver loop" error.
        let frame: number | undefined;
        const place_soon = (): void => {
            frame ??= requestAnimationFrame(() => {
                frame = undefined;
                place_glide(false);
            });
        };
        const observer =
            typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(place_soon);
        // Topics that trade places leave the list at its size.
        const rows_observer = new MutationObserver(place_soon);
        const scroller = options.get_scroller();
        const on_scroll = (): void => {
            if (scroller !== undefined) {
                place_open_channel_paper(scroller);
            }
        };
        scroller?.addEventListener("scroll", on_scroll, {passive: true});
        for (const element of [scroller, options.get_content()]) {
            if (element !== undefined) {
                observer?.observe(element);
            }
        }
        const content = options.get_content();
        if (content !== undefined) {
            rows_observer.observe(content, {childList: true, subtree: true});
        }
        return () => {
            scroller?.removeEventListener("scroll", on_scroll);
            observer?.disconnect();
            rows_observer.disconnect();
            if (frame !== undefined) {
                cancelAnimationFrame(frame);
            }
        };
    });

    return {place_glide};
}
