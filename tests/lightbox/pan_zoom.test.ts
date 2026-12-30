// @vitest-environment jsdom

import {flush} from "solid-js";
import {describe, expect, it, vi} from "vitest";

import type {ImageView, Point} from "../../src/lightbox/pan_zoom.ts";
import {
    MAX_ZOOM,
    MIN_ZOOM,
    ZOOM_STEP,
    create_pan_zoom,
    keep_in_view,
    whole_image,
    zoom_view,
} from "../../src/lightbox/pan_zoom.ts";

const frame = {width: 1000, height: 800};
const image = {width: 400, height: 300};

// Where a point of the image shows, relative to the frame's center.
function shown_at(view: ImageView, point: Point): Point {
    return {x: view.x + point.x * view.zoom, y: view.y + point.y * view.zoom};
}

describe("zoom_view", () => {
    it("keeps the part of the image under the pointer there", () => {
        const zoomed = zoom_view(whole_image, 2, {x: 100, y: -50}, {x: 100, y: -50});
        expect(shown_at(zoomed, {x: 100, y: -50})).toEqual({x: 100, y: -50});
        // Fingers can also move while they zoom.
        const moved = zoom_view(zoomed, 4, {x: 100, y: -50}, {x: 120, y: -10});
        expect(shown_at(moved, {x: 100, y: -50})).toEqual({x: 120, y: -10});
    });

    it("stops at the greatest and the least zoom", () => {
        const origin = {x: 0, y: 0};
        expect(zoom_view(whole_image, 100, origin, origin).zoom).toBe(MAX_ZOOM);
        expect(zoom_view(whole_image, 0.01, origin, origin).zoom).toBe(MIN_ZOOM);
    });

    it("is back at the first zoom after as many steps out as in", () => {
        const origin = {x: 0, y: 0};
        const zoomed = zoom_view(whole_image, ZOOM_STEP, origin, origin);
        expect(zoom_view(zoomed, zoomed.zoom / ZOOM_STEP, origin, origin)).toEqual(whole_image);
    });
});

describe("keep_in_view", () => {
    it("leaves a part of a dragged image in the frame", () => {
        expect(keep_in_view({zoom: 2, x: 300, y: -200}, frame, image)).toEqual({
            zoom: 2,
            x: 300,
            y: -200,
        });
        // 100 pixels of it at each edge.
        expect(keep_in_view({zoom: 2, x: 5000, y: -5000}, frame, image)).toEqual({
            zoom: 2,
            x: 800,
            y: -600,
        });
    });
});

describe("create_pan_zoom", () => {
    function make_frame(
        pan_zoom: ReturnType<typeof create_pan_zoom>,
        pointer_type = "mouse",
    ): {
        touch: (type: "down" | "move" | "end", id: number, x: number, y: number) => void;
        turn_wheel: (delta_y: number, x: number, y: number) => WheelEvent;
    } {
        const element = document.createElement("div");
        const img = document.createElement("img");
        element.append(img);
        for (const [target, size] of [
            [element, frame],
            [img, image],
        ] as const) {
            Object.defineProperties(target, {
                clientWidth: {value: size.width},
                clientHeight: {value: size.height},
            });
        }
        element.setPointerCapture = () => undefined;
        element.addEventListener("pointerdown", pan_zoom.on_pointer_down);
        element.addEventListener("pointermove", pan_zoom.on_pointer_move);
        element.addEventListener("pointerup", pan_zoom.on_pointer_end);
        element.addEventListener("wheel", pan_zoom.on_wheel);
        return {
            turn_wheel(delta_y, client_x, client_y) {
                const event = new WheelEvent("wheel", {
                    deltaY: delta_y,
                    clientX: client_x,
                    clientY: client_y,
                    cancelable: true,
                });
                element.dispatchEvent(event);
                flush();
                return event;
            },
            touch(type, pointer_id, client_x, client_y) {
                element.dispatchEvent(
                    new PointerEvent(type === "end" ? "pointerup" : `pointer${type}`, {
                        pointerId: pointer_id,
                        clientX: client_x,
                        clientY: client_y,
                        pointerType: pointer_type,
                    }),
                );
                flush();
            },
        };
    }

    it("tells of a finger that swipes the whole image away", () => {
        const on_swipe = vi.fn();
        const pan_zoom = create_pan_zoom(on_swipe);
        const {touch} = make_frame(pan_zoom, "touch");
        touch("down", 1, 0, 0);
        touch("move", 1, -80, 30);
        expect(pan_zoom.transform()).toBe("translate(-80px, 0px) scale(1)");
        touch("end", 1, -80, 30);
        expect(on_swipe.mock.calls).toEqual([["left"]]);
        expect(pan_zoom.is_reset()).toBe(true);
        touch("down", 1, 0, 0);
        touch("move", 1, 80, 0);
        touch("end", 1, 80, 0);
        expect(on_swipe).toHaveBeenLastCalledWith("right");

        // Not far enough, or with a second finger or a zoomed image.
        on_swipe.mockClear();
        touch("down", 1, 0, 0);
        touch("move", 1, 40, 0);
        touch("end", 1, 40, 0);
        expect(pan_zoom.is_reset()).toBe(true);
        touch("down", 1, 0, 0);
        touch("down", 2, 50, 0);
        touch("move", 2, 100, 0);
        touch("end", 2, 100, 0);
        touch("move", 1, 200, 0);
        touch("end", 1, 200, 0);
        expect(pan_zoom.zoom()).toBe(2);
        touch("down", 1, 0, 0);
        touch("move", 1, 100, 0);
        touch("end", 1, 100, 0);
        expect(on_swipe).not.toHaveBeenCalled();
    });

    it("zooms with two fingers, then moves with the one that stays", () => {
        const pan_zoom = create_pan_zoom();
        const {touch} = make_frame(pan_zoom);
        touch("down", 1, -50, 0);
        touch("move", 1, -60, 0);
        // One finger moves an image that fits too.
        expect(pan_zoom.transform()).toBe("translate(-10px, 0px) scale(1)");
        expect(pan_zoom.is_reset()).toBe(false);
        touch("move", 1, -50, 0);
        expect(pan_zoom.is_reset()).toBe(true);
        touch("down", 2, 50, 0);
        touch("move", 2, 150, 0);
        expect(pan_zoom.zoom()).toBe(2);
        expect(pan_zoom.transform()).toBe("translate(50px, 0px) scale(2)");
        touch("end", 2, 150, 0);
        expect(pan_zoom.moving()).toBe(true);
        touch("move", 1, -40, 25);
        expect(pan_zoom.transform()).toBe("translate(60px, 25px) scale(2)");
        touch("end", 1, -40, 25);
        expect(pan_zoom.moving()).toBe(false);
        touch("move", 1, 500, 500);
        expect(pan_zoom.transform()).toBe("translate(60px, 25px) scale(2)");
        pan_zoom.reset();
        flush();
        expect(pan_zoom.zoom()).toBe(1);
    });

    it("zooms about the pointer with the mouse wheel", () => {
        const pan_zoom = create_pan_zoom();
        const {turn_wheel} = make_frame(pan_zoom);
        // jsdom puts the frame's center at the page's corner.
        const event = turn_wheel(-100, 100, 50);
        // The page behind does not scroll.
        expect(event.defaultPrevented).toBe(true);
        expect(pan_zoom.zoom()).toBeCloseTo(ZOOM_STEP ** 0.5);
        turn_wheel(-100, 100, 50);
        expect(pan_zoom.zoom()).toBeCloseTo(ZOOM_STEP);
        turn_wheel(100, 100, 50);
        turn_wheel(100, 100, 50);
        expect(pan_zoom.zoom()).toBeCloseTo(1);
    });

    it("does nothing for events without a frame", () => {
        const pan_zoom = create_pan_zoom();
        pan_zoom.on_wheel(new WheelEvent("wheel", {deltaY: -100}));
        pan_zoom.on_pointer_down(new PointerEvent("pointerdown"));
        pan_zoom.on_pointer_move(new PointerEvent("pointermove", {clientX: 50}));
        flush();
        expect(pan_zoom.is_reset()).toBe(true);
        expect(pan_zoom.moving()).toBe(false);
    });

    it("zooms about the middle with the buttons", () => {
        const pan_zoom = create_pan_zoom();
        pan_zoom.zoom_by(ZOOM_STEP);
        flush();
        expect(pan_zoom.transform()).toBe(`translate(0px, 0px) scale(${ZOOM_STEP})`);
    });
});
