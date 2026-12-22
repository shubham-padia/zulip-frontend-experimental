import {afterEach, describe, expect, it, vi} from "vitest";

import {
    image_preview_settings,
    pick_thumbnail_formats,
} from "../../src/rendered_markdown/thumbnail.ts";

// The server's default THUMBNAIL_OUTPUT_FORMATS, as the dev server
// sends them.
const server_thumbnail_formats = [
    {name: "840x560-anim.webp", max_width: 840, max_height: 560, format: "webp", animated: true},
    {name: "840x560.webp", max_width: 840, max_height: 560, format: "webp", animated: false},
];

afterEach(() => {
    vi.unstubAllGlobals();
});

describe("pick_thumbnail_formats", () => {
    it("picks the formats closest to 840px wide, preferring webp", () => {
        expect(pick_thumbnail_formats(server_thumbnail_formats)).toEqual({
            preferred: "840x560.webp",
            animated: "840x560-anim.webp",
        });
        expect(
            pick_thumbnail_formats([
                {name: "300x200.webp", max_width: 300, format: "webp", animated: false},
                {name: "800x600.png", max_width: 800, format: "png", animated: false},
                {name: "800x600.jpg", max_width: 800, format: "jpg", animated: false},
                {name: "800x600-anim.gif", max_width: 800, format: "gif", animated: true},
                {name: "800x600-anim.avif", max_width: 800, format: "avif", animated: true},
            ]),
        ).toEqual({preferred: "800x600.jpg", animated: "800x600-anim.gif"});
    });

    it("needs a still and an animated format", () => {
        expect(pick_thumbnail_formats([])).toBeUndefined();
        expect(pick_thumbnail_formats(server_thumbnail_formats.slice(1))).toBeUndefined();
    });
});

describe("image_preview_settings", () => {
    it("reads the server's formats and the user's setting", () => {
        expect(
            image_preview_settings({
                server_thumbnail_formats,
                realm_media_preview_size: 125,
                user_settings: {web_animate_image_previews: "always"},
            }),
        ).toEqual({
            formats: {preferred: "840x560.webp", animated: "840x560-anim.webp"},
            animate: "always",
            is_mobile: false,
            size_em: 12.5,
        });
    });

    it("falls back to Zulip's defaults", () => {
        expect(
            image_preview_settings({user_settings: {web_animate_image_previews: "sometimes"}}),
        ).toEqual({formats: undefined, animate: "on_hover", is_mobile: false, size_em: 10});
    });

    it("knows mobile browsers", () => {
        vi.stubGlobal("navigator", {userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0)"});
        expect(image_preview_settings({}).is_mobile).toBe(true);
    });
});
