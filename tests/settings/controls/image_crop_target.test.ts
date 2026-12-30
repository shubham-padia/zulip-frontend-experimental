import {expect, it} from "vitest";

import {
    cropped_image_style,
    ratio_of_zoom,
    zoom_of_ratio,
} from "../../../src/settings/controls/image_crop_target.ts";

it("enlarges an image by the same factor for each step of the slider", () => {
    expect(ratio_of_zoom(0, 0.2)).toBeCloseTo(0.2);
    expect(ratio_of_zoom(1, 0.2)).toBeCloseTo(1);
    expect(ratio_of_zoom(0.5, 0.2) / ratio_of_zoom(0, 0.2)).toBeCloseTo(
        ratio_of_zoom(1, 0.2) / ratio_of_zoom(0.5, 0.2),
    );
    expect(zoom_of_ratio(ratio_of_zoom(0.3, 0.2), 0.2)).toBeCloseTo(0.3);
    // A wheel can go past both ends.
    expect(zoom_of_ratio(0.1, 0.2)).toBe(0);
    expect(zoom_of_ratio(100, 0.2)).toBe(1);
});

it("draws the cropped part of an image in a box of any size", () => {
    expect(
        cropped_image_style({
            image: {left: 0, top: 0, width: 400, height: 200},
            canvas: {left: 10, top: 20, width: 400, height: 200},
            crop_box: {left: 110, top: 70, width: 100, height: 100},
        }),
    ).toEqual({width: "400%", height: "200%", transform: "translate(-25%, -25%) rotate(0deg)"});
    // Turned, the image sticks out of the space it takes.
    expect(
        cropped_image_style({
            image: {left: -100, top: 100, width: 400, height: 200, rotate: 90},
            canvas: {left: 0, top: 0, width: 200, height: 400},
            crop_box: {left: 0, top: 0, width: 200, height: 200},
        }),
    ).toEqual({width: "200%", height: "100%", transform: "translate(-25%, 50%) rotate(90deg)"});
});
