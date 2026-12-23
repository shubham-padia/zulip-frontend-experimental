// Whether an element, such as the main column, is wide enough for a
// layout. Its room depends on the sidebars, not only on the window.

import type {Accessor} from "solid-js";
import {createMemo, createSignal, onSettled} from "solid-js";

import {scaled_px} from "./information_density.ts";

export function create_has_room(options: {
    element: () => HTMLElement | undefined;
    // At the default font size; larger text needs more.
    min_width_px: number;
    font_size_px: Accessor<number | undefined>;
}): Accessor<boolean> {
    const [width, set_width] = createSignal(0);
    onSettled(() => {
        const element = options.element();
        // The unit tests' jsdom has no ResizeObserver and no layout.
        if (element === undefined || typeof ResizeObserver === "undefined") {
            return undefined;
        }
        const measure = (): void => {
            set_width(element.clientWidth);
        };
        measure();
        const observer = new ResizeObserver(measure);
        observer.observe(element);
        return () => {
            observer.disconnect();
        };
    });
    return createMemo(() => width() >= options.min_width_px * scaled_px(options.font_size_px()));
}
