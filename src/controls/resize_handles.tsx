// Edges and corners to resize a centered box with, as zulip/zulip's
// web/src/box_resize.ts (Apache-2.0). The box stays centered, so it
// grows by twice the distance the pointer moves, and the edge stays
// under the pointer. The box's own minimum and maximum sizes apply.

import "./resize_handles.css";

import type {JSX} from "@solidjs/web";
import {For} from "solid-js";

import {clamp} from "../util.ts";

import {move_resize_grip} from "./resize_grip.ts";

type Handle = {
    name: string;
    // Which way the pointer moves to make the box larger: 1 for right
    // or down, -1 for left or up, 0 for neither.
    x: number;
    y: number;
};

// The corners come last, over the edges.
const handles: Handle[] = [
    {name: "top", x: 0, y: -1},
    {name: "bottom", x: 0, y: 1},
    {name: "left", x: -1, y: 0},
    {name: "right", x: 1, y: 0},
    {name: "top-left", x: -1, y: -1},
    {name: "top-right", x: 1, y: -1},
    {name: "bottom-left", x: -1, y: 1},
    {name: "bottom-right", x: 1, y: 1},
];

// "none" and "auto" are no bound.
function parse_bound(value: string, fallback: number): number {
    const bound = Number.parseFloat(value);
    return Number.isFinite(bound) ? bound : fallback;
}

function clamp_size(size: number, min: string, max: string): number {
    return clamp(size, parse_bound(min, 0), parse_bound(max, Infinity));
}

export function ResizeHandles(props: {box: () => HTMLElement | undefined}): JSX.Element {
    let start: {x: number; y: number; width: number; height: number} | undefined;

    function on_pointer_down(event: PointerEvent & {currentTarget: HTMLElement}): void {
        const box = props.box();
        if (box === undefined) {
            return;
        }
        // The focus stays where it is.
        event.preventDefault();
        const {width, height} = box.getBoundingClientRect();
        start = {x: event.clientX, y: event.clientY, width, height};
        event.currentTarget.setPointerCapture(event.pointerId);
    }

    function on_pointer_move(event: PointerEvent, handle: Handle): void {
        const box = props.box();
        if (start === undefined || box === undefined) {
            return;
        }
        // Without the bounds here, the pointer would have to come back
        // all the way before the box got smaller again.
        const style = getComputedStyle(box);
        if (handle.x !== 0) {
            const width = start.width + 2 * handle.x * (event.clientX - start.x);
            box.style.width = `${clamp_size(width, style.minWidth, style.maxWidth)}px`;
        }
        if (handle.y !== 0) {
            const height = start.height + 2 * handle.y * (event.clientY - start.y);
            box.style.height = `${clamp_size(height, style.minHeight, style.maxHeight)}px`;
        }
    }

    function stop(): void {
        start = undefined;
    }

    function edge_class(handle: Handle): string {
        if (handle.x !== 0 && handle.y !== 0) {
            return "";
        }
        return handle.x === 0 ? "resize-edge-flat" : "resize-edge-upright";
    }

    return (
        <For each={handles}>
            {(handle) => (
                <div
                    class={["resize-handle", `resize-handle-${handle.name}`, edge_class(handle)]}
                    onPointerDown={on_pointer_down}
                    onPointerMove={(event) => {
                        move_resize_grip(event);
                        on_pointer_move(event, handle);
                    }}
                    onPointerUp={stop}
                    onPointerCancel={stop}
                />
            )}
        </For>
    );
}
