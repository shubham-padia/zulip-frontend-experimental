import {flush} from "solid-js";
import {describe, expect, it} from "vitest";

import type {ImageView, Point} from "../../src/lightbox/pan_zoom.ts";
import {
    MAX_ZOOM,
    MIN_ZOOM,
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
        expect(zoom_view(whole_image, 0.001, origin, origin).zoom).toBe(MIN_ZOOM);
    });

    it("returns to the whole image after as many steps out as in", () => {
        const origin = {x: 0, y: 0};
        let view = whole_image;
        for (const factor of [Math.SQRT2, Math.SQRT2, Math.SQRT1_2, Math.SQRT1_2]) {
            view = zoom_view(view, view.zoom * factor, origin, origin);
        }
        expect(view.zoom).toBe(1);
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
    function make_frame(pan_zoom: ReturnType<typeof create_pan_zoom>): {
        touch: (type: "down" | "move" | "end", id: number, x: number, y: number) => void;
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
        return {
            touch(type, pointer_id, client_x, client_y) {
                element.dispatchEvent(
                    new PointerEvent(type === "end" ? "pointerup" : `pointer${type}`, {
                        pointerId: pointer_id,
                        clientX: client_x,
                        clientY: client_y,
                    }),
                );
                flush();
            },
        };
    }

    it("zooms with two fingers, then moves with the one that stays", () => {
        const pan_zoom = create_pan_zoom();
        const {touch} = make_frame(pan_zoom);
        touch("down", 1, -50, 0);
        touch("move", 1, -60, 0);
        // One finger also moves an image that fits.
        expect(pan_zoom.transform()).toBe("translate(-10px, 0px) scale(1)");
        expect(pan_zoom.is_changed()).toBe(true);
        touch("move", 1, -50, 0);
        expect(pan_zoom.is_changed()).toBe(false);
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
});
