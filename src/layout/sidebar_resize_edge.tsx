// The edge between the left sidebar and the page, to drag, or to move
// with the arrow keys. A double click gives the sidebar its own width
// again.

import "../controls/resize_handles.css";
import "./sidebar_resize_edge.css";

import type {JSX} from "@solidjs/web";
import {createSignal, flush} from "solid-js";

import {move_resize_grip} from "../controls/resize_grip.ts";
import {$t} from "../i18n.ts";

import {is_page_rtl, reading_order_key} from "./page_direction.ts";
import type {SidebarWidth} from "./sidebar_width.ts";
import {
    DEFAULT_SIDEBAR_WIDTH,
    MAX_SIDEBAR_WIDTH,
    MAX_WINDOW_SHARE,
    MIN_SIDEBAR_WIDTH,
} from "./sidebar_width.ts";

const KEY_STEP = 10;

export function SidebarResizeEdge(props: {
    width: SidebarWidth;
    // The size on screen of a pixel at the default font size.
    scale: number;
    sidebar_id: string;
}): JSX.Element {
    const [window_width, set_window_width] = createSignal(window.innerWidth);
    // The window's width matters only from here on.
    function measure_window(): void {
        set_window_width(window.innerWidth);
    }
    const largest = (): number =>
        Math.min(MAX_SIDEBAR_WIDTH, Math.floor((window_width() * MAX_WINDOW_SHARE) / props.scale));
    // As --open-left-sidebar-width in app_variables.css.
    const default_width = (): number =>
        Math.min(
            DEFAULT_SIDEBAR_WIDTH,
            Math.round(Math.max(DEFAULT_SIDEBAR_WIDTH, window_width() / 3) / props.scale),
        );
    const shown_width = (): number => Math.min(props.width.chosen() ?? default_width(), largest());
    // In a window that is too small for the chosen width, only a
    // narrower one is a new choice.
    function set_width(width: number): void {
        if (width < shown_width() || shown_width() < largest()) {
            props.width.set(Math.min(width, largest()));
        }
    }
    let start: {x: number; width: number} | undefined;
    // A press alone does not make the default a choice.
    let has_moved = false;

    function stop(): void {
        if (start !== undefined && has_moved) {
            props.width.save();
        }
        start = undefined;
        has_moved = false;
    }

    function width_after_key(key: string): number | undefined {
        switch (reading_order_key(key)) {
            case "ArrowLeft":
                return shown_width() - KEY_STEP;
            case "ArrowRight":
                return shown_width() + KEY_STEP;
            case "Home":
                return MIN_SIDEBAR_WIDTH;
            case "End":
                return MAX_SIDEBAR_WIDTH;
            default:
                return undefined;
        }
    }

    return (
        <div
            class="resize-handle resize-edge-upright sidebar-resize-edge"
            role="separator"
            tabindex="0"
            aria-orientation="vertical"
            aria-label={$t({defaultMessage: "Resize left sidebar"})}
            aria-controls={props.sidebar_id}
            aria-valuemin={MIN_SIDEBAR_WIDTH}
            aria-valuemax={largest()}
            aria-valuenow={shown_width()}
            onFocus={measure_window}
            onPointerDown={(event) => {
                if (event.button !== 0) {
                    return;
                }
                // The focus stays where it is.
                event.preventDefault();
                measure_window();
                flush();
                start = {x: event.clientX, width: shown_width()};
                event.currentTarget.setPointerCapture(event.pointerId);
            }}
            onPointerMove={(event) => {
                move_resize_grip(event);
                if (start !== undefined) {
                    const moved = (event.clientX - start.x) * (is_page_rtl() ? -1 : 1);
                    has_moved ||= moved !== 0;
                    if (has_moved) {
                        set_width(start.width + moved / props.scale);
                    }
                }
            }}
            onPointerUp={stop}
            onPointerCancel={stop}
            onLostPointerCapture={stop}
            onDblClick={() => {
                props.width.set(undefined);
                props.width.save();
            }}
            onKeyDown={(event) => {
                measure_window();
                flush();
                // Enter would go to the message box.
                if (event.key === "Enter") {
                    event.preventDefault();
                    event.stopPropagation();
                    return;
                }
                const width =
                    event.altKey || event.ctrlKey || event.metaKey || event.shiftKey
                        ? undefined
                        : width_after_key(event.key);
                if (width !== undefined) {
                    event.preventDefault();
                    event.stopPropagation();
                    set_width(width);
                    props.width.save();
                }
            }}
        />
    );
}
