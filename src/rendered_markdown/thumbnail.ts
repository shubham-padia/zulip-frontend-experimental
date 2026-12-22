// Which thumbnails image previews show, adapted from zulip/zulip's
// web/src/thumbnail.ts and web/src/postprocess_content.ts
// (Apache-2.0).

import * as z from "zod/mini";

import type {SettingsData} from "../settings/settings_data.ts";
import {read_setting, read_user_setting} from "../settings/settings_data.ts";

const thumbnail_format_schema = z.object({
    name: z.string(),
    max_width: z.number(),
    format: z.string(),
    animated: z.boolean(),
});

type ThumbnailFormat = z.infer<typeof thumbnail_format_schema>;

const animate_image_previews_schema = z.enum(["always", "on_hover", "never"]);

export type AnimateImagePreviews = z.infer<typeof animate_image_previews_schema>;

export type ImagePreviewSettings = {
    // The names of the still and animated thumbnails to show, such
    // as "840x560.webp" and "840x560-anim.webp", or undefined if the
    // server did not list its thumbnail formats.
    formats: {preferred: string; animated: string} | undefined;
    // The user's web_animate_image_previews setting.
    animate: AnimateImagePreviews;
    // Whether hovering is impossible, so that "on_hover" plays
    // animated images, as in Zulip on mobile web.
    is_mobile: boolean;
    // How tall previews are, in ems.
    size_em: number;
};

// As Zulip's thumbnail.initialize: the formats closest to 840px wide,
// preferring webp.
export function pick_thumbnail_formats(
    formats: ThumbnailFormat[],
): {preferred: string; animated: string} | undefined {
    const format_preferences = ["webp", "jpg", "gif"];
    const format_rank = (format: string): number => {
        const index = format_preferences.indexOf(format);
        return index === -1 ? format_preferences.length : index;
    };
    const sorted = formats.toSorted((a, b) => {
        if (a.max_width !== b.max_width) {
            return Math.abs(a.max_width - 840) < Math.abs(b.max_width - 840) ? -1 : 1;
        }
        return format_rank(a.format) - format_rank(b.format);
    });
    const preferred = sorted.find((format) => !format.animated);
    const animated = sorted.find((format) => format.animated);
    if (preferred === undefined || animated === undefined) {
        return undefined;
    }
    return {preferred: preferred.name, animated: animated.name};
}

// As Zulip's thumbnail.get_media_preview_size: how tall previews of
// images and videos are, in ems, by the organization's setting.
export function media_preview_size_em(settings_data: SettingsData): number {
    return (read_setting(settings_data, "realm_media_preview_size", z.number()) ?? 100) / 10;
}

// As Zulip's util.is_mobile.
function is_mobile(): boolean {
    return /android|webos|iphone|ipad|ipod|blackberry|iemobile|opera mini/i.test(
        navigator.userAgent,
    );
}

export function image_preview_settings(settings_data: SettingsData): ImagePreviewSettings {
    const formats = z
        .array(thumbnail_format_schema)
        .safeParse(settings_data["server_thumbnail_formats"]);
    return {
        formats: formats.success ? pick_thumbnail_formats(formats.data) : undefined,
        // Zulip's default.
        animate:
            read_user_setting(
                settings_data,
                "web_animate_image_previews",
                animate_image_previews_schema,
            ) ?? "on_hover",
        is_mobile: is_mobile(),
        size_em: media_preview_size_em(settings_data),
    };
}

// The thumbnail path with another thumbnail's name, as Zulip replaces
// the last part of the path.
export function with_thumbnail_name(path: string, name: string): string {
    return path.replace(/\/[^/]+$/, () => `/${name}`);
}
