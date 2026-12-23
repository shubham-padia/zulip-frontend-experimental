import type {JSX} from "@solidjs/web";
import {Portal} from "@solidjs/web";
import {onSettled} from "solid-js";

// The suggestions go at the end of the page, placed under the field,
// since the navbar has the frame's colors and they have the page's.
export function SuggestionsLayer(props: {
    field: () => HTMLElement | undefined;
    children: JSX.Element;
}): JSX.Element {
    let layer: HTMLDivElement | undefined;
    function place(): void {
        const field = props.field();
        if (layer === undefined || field === undefined) {
            return;
        }
        const rect = field.getBoundingClientRect();
        layer.style.setProperty("top", `${rect.bottom}px`);
        layer.style.setProperty("left", `${rect.left}px`);
        layer.style.setProperty("width", `${rect.width}px`);
    }
    onSettled(() => {
        place();
        // The field widens as it takes the focus, opens over the
        // navbar on narrow screens, and moves with the window's width.
        const observer =
            typeof ResizeObserver === "undefined"
                ? undefined
                : new ResizeObserver(() => {
                      // Placing the layer in the next frame avoids the
                      // "ResizeObserver loop" error.
                      requestAnimationFrame(place);
                  });
        const field = props.field();
        if (field !== undefined) {
            observer?.observe(field);
        }
        observer?.observe(document.documentElement);
        return () => {
            observer?.disconnect();
        };
    });
    return (
        <Portal>
            <div
                ref={(element) => {
                    layer = element;
                }}
                class="search-box-suggestions-layer"
            >
                {props.children}
            </div>
        </Portal>
    );
}
