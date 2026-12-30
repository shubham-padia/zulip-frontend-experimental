// Zooming an image and moving it, with buttons, keys, the wheel, a
// mouse or one or two fingers, as zulip/zulip's web/src/lightbox.ts
// does with the panzoom library (Apache-2.0). One finger on an image
// that fits the frame swipes it away instead.

import type {Accessor} from "solid-js";
import {createSignal, untrack} from "solid-js";

// As Zulip's limits. At 1, the image fits the frame.
export const MIN_ZOOM = 1 / 16;
export const MAX_ZOOM = 64;
export const ZOOM_STEP = Math.SQRT2;

// How much of a zoomed image stays in the frame, in pixels of the
// image at its unzoomed size, however far it is dragged, as in Zulip.
const KEPT_IN_VIEW_PX = 50;

// How far a finger drags the image to swipe it away.
const SWIPE_DISTANCE_PX = 60;

export type Point = {x: number; y: number};
export type Size = {width: number; height: number};

// The image is drawn zoomed about its center, which is moved from the
// center of the frame by x and y, in the frame's pixels.
export type ImageView = {zoom: number; x: number; y: number};

export const whole_image: ImageView = {zoom: 1, x: 0, y: 0};

// The view with another zoom, in which the part of the image that was
// at `from` is at `to`. Both are relative to the frame's center.
export function zoom_view(view: ImageView, zoom: number, from: Point, to: Point): ImageView {
    // As many steps out as in end at exactly the first zoom, though the
    // factors are rounded.
    const exact_zoom = Math.abs(zoom - whole_image.zoom) < 1e-9 ? whole_image.zoom : zoom;
    const new_zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, exact_zoom));
    const ratio = new_zoom / view.zoom;
    return {
        zoom: new_zoom,
        x: to.x - (from.x - view.x) * ratio,
        y: to.y - (from.y - view.y) * ratio,
    };
}

// How far the image's center may be from the frame's, along one axis.
function clamp_offset(offset: number, frame_length: number, length: number, kept: number): number {
    const furthest = Math.max(0, (frame_length + length) / 2 - Math.min(kept, length));
    return Math.min(furthest, Math.max(-furthest, offset));
}

// The size of the image is the one it has unzoomed.
export function keep_in_view(view: ImageView, frame: Size, image: Size): ImageView {
    const {zoom} = view;
    const kept = KEPT_IN_VIEW_PX * zoom;
    return {
        zoom,
        x: clamp_offset(view.x, frame.width, image.width * zoom, kept),
        y: clamp_offset(view.y, frame.height, image.height * zoom, kept),
    };
}

export type PanZoom = {
    zoom: Accessor<number>;
    // Whether the image is where it was at first, whole and centered.
    is_reset: Accessor<boolean>;
    // The image's CSS transform.
    transform: Accessor<string>;
    // Whether fingers or the mouse move the image now.
    moving: Accessor<boolean>;
    zoom_by: (factor: number) => void;
    reset: () => void;
    // Handlers for the frame, whose only image is the one to move.
    on_wheel: (event: WheelEvent) => void;
    on_pointer_down: (event: PointerEvent) => void;
    on_pointer_move: (event: PointerEvent) => void;
    on_pointer_end: (event: PointerEvent) => void;
};

function middle(points: Point[]): Point {
    const sum = (values: number[]): number => values.reduce((total, value) => total + value, 0);
    return {
        x: sum(points.map((point) => point.x)) / points.length,
        y: sum(points.map((point) => point.y)) / points.length,
    };
}

export function create_pan_zoom(
    // A finger moved the whole image to the left or right, and let go.
    on_swipe?: (direction: "left" | "right") => void,
): PanZoom {
    const [view, set_view] = createSignal<ImageView>(whole_image);
    const [moving, set_moving] = createSignal(false);
    // Where the mouse button or each finger is, by pointer id.
    const pointers = new Map<number, Point>();
    // Whether a finger may be swiping, until another joins it.
    let may_swipe = false;

    function point_in_frame(event: MouseEvent): Point | undefined {
        if (!(event.currentTarget instanceof HTMLElement)) {
            return undefined;
        }
        const frame = event.currentTarget.getBoundingClientRect();
        return {
            x: event.clientX - (frame.left + frame.width / 2),
            y: event.clientY - (frame.top + frame.height / 2),
        };
    }

    function change_view(frame: EventTarget | null, change: (view: ImageView) => ImageView): void {
        const image = frame instanceof HTMLElement ? frame.querySelector("img") : null;
        set_view((current) => {
            const changed = change(current);
            return frame instanceof HTMLElement && image !== null
                ? keep_in_view(
                      changed,
                      {width: frame.clientWidth, height: frame.clientHeight},
                      {width: image.clientWidth, height: image.clientHeight},
                  )
                : changed;
        });
    }

    function is_reset(): boolean {
        const {zoom, x, y} = view();
        return zoom === whole_image.zoom && x === whole_image.x && y === whole_image.y;
    }

    return {
        zoom: () => view().zoom,
        is_reset,
        transform: () => `translate(${view().x}px, ${view().y}px) scale(${view().zoom})`,
        moving,
        // About the middle of the frame.
        zoom_by(factor) {
            const center = {x: 0, y: 0};
            set_view((current) => zoom_view(current, current.zoom * factor, center, center));
        },
        reset() {
            set_view(whole_image);
        },
        // About the pointer.
        on_wheel(event) {
            const point = point_in_frame(event);
            if (point === undefined) {
                return;
            }
            event.preventDefault();
            const factor = event.deltaY < 0 ? ZOOM_STEP ** 0.5 : ZOOM_STEP ** -0.5;
            change_view(event.currentTarget, (current) =>
                zoom_view(current, current.zoom * factor, point, point),
            );
        },
        on_pointer_down(event) {
            const point = point_in_frame(event);
            if (point === undefined || !(event.currentTarget instanceof HTMLElement)) {
                return;
            }
            // The image follows the finger outside the frame too.
            event.currentTarget.setPointerCapture(event.pointerId);
            may_swipe = event.pointerType === "touch" && pointers.size === 0 && untrack(is_reset);
            pointers.set(event.pointerId, point);
            set_moving(true);
        },
        // One pointer moves the image. Two also zoom it, by how much
        // further apart they are, about the middle between them.
        on_pointer_move(event) {
            const point = point_in_frame(event);
            if (point === undefined || !pointers.has(event.pointerId)) {
                return;
            }
            const before = pointers.values().toArray();
            pointers.set(event.pointerId, point);
            const after = pointers.values().toArray();
            const distance = ([one, other]: Point[]): number =>
                one === undefined || other === undefined
                    ? 1
                    : Math.max(1, Math.hypot(one.x - other.x, one.y - other.y));
            if (may_swipe) {
                // Only sideways.
                set_view((current) => ({...current, x: current.x + point.x - before[0]!.x}));
                return;
            }
            const factor = distance(after) / distance(before);
            change_view(event.currentTarget, (current) =>
                zoom_view(current, current.zoom * factor, middle(before), middle(after)),
            );
        },
        on_pointer_end(event) {
            pointers.delete(event.pointerId);
            set_moving(pointers.size > 0);
            if (may_swipe) {
                may_swipe = false;
                const {x} = untrack(view);
                set_view(whole_image);
                if (event.type === "pointerup" && Math.abs(x) >= SWIPE_DISTANCE_PX) {
                    on_swipe?.(x < 0 ? "left" : "right");
                }
            }
        },
    };
}
