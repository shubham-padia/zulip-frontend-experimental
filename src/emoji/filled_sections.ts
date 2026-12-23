// Which sections of the emoji picker have their emoji in the page: the
// first ones at once, and each other as it scrolls near.

import type {Accessor} from "solid-js";
import {createEffect, createSignal, flush, onCleanup, onSettled} from "solid-js";

import type {EmojiPickerSection} from "./emoji_picker_catalog.ts";

const INITIAL_SECTIONS = 2;

export function create_filled_sections(
    sections: Accessor<EmojiPickerSection[]>,
    // The element that scrolls the sections.
    get_map: () => HTMLElement,
): {is_filled: (section: number) => boolean; fill: (section: number) => void} {
    // Without an IntersectionObserver, which only the unit tests lack,
    // every section is filled.
    const lazy = typeof IntersectionObserver !== "undefined";
    const [filled, set_filled] = createSignal<ReadonlySet<number>>(() => {
        // Other sections start with the first ones filled again.
        sections();
        return new Set(Array.from({length: INITIAL_SECTIONS}).keys());
    });
    let observer: IntersectionObserver | undefined;
    function observe_sections(): void {
        if (observer === undefined) {
            return;
        }
        observer.disconnect();
        for (const element of get_map().querySelectorAll("[data-section-index]")) {
            observer.observe(element);
        }
    }
    createEffect(sections, () => {
        observe_sections();
    });
    const is_filled = (section: number): boolean => !lazy || filled().has(section);
    function fill(section: number): void {
        if (!is_filled(section)) {
            set_filled(new Set([...filled(), section]));
            flush();
        }
    }
    onCleanup(() => {
        observer?.disconnect();
    });
    onSettled(() => {
        if (lazy) {
            observer = new IntersectionObserver(
                (entries) => {
                    for (const entry of entries) {
                        const section = Number(entry.target.getAttribute("data-section-index"));
                        if (entry.isIntersecting) {
                            fill(section);
                        }
                    }
                },
                {root: get_map(), rootMargin: `${get_map().clientHeight / 2}px 0px`},
            );
            observe_sections();
        }
    });
    return {is_filled, fill};
}
