// The images and videos of messages that the lightbox shows, read
// from processed message content. Adapted from zulip/zulip's
// web/src/lightbox.ts (Apache-2.0).

import {upload_download_url} from "../links.ts";
import {IMAGE_WRAPPER_SELECTOR, upload_path} from "../rendered_markdown/postprocess_content.ts";
import {with_thumbnail_name} from "../rendered_markdown/thumbnail.ts";
import {is_numeric_string, robust_url_decode} from "../util.ts";

// The preview that a message shows of an image or video.
export type MediaElement = HTMLImageElement | HTMLVideoElement;

export type LightboxMedia = {
    kind: "image" | "video" | "embed";
    // The preview the message shows, which the lightbox shows while
    // the full-size file loads, and in its list of media.
    preview_src: string | undefined;
    // For a video with no preview image: the message's own video,
    // whose first frame the list of media shows instead.
    preview_video_src: string | undefined;
    // The full-size image or video.
    full_src: string;
    // For an uploaded file: where the server serves it for saving.
    download_url: string | undefined;
    // For a YouTube, Vimeo or other video player: the page to embed.
    embed_url: string | undefined;
    // Where the preview links to, which "Open original" opens.
    url: string;
    title: string;
    // The message the preview is in, if it is in one.
    message_id: number | undefined;
    // Whether the preview is in a dialog, such as the edit history.
    is_in_dialog: boolean;
    // The previewed element, to find it again in the message list.
    element: MediaElement;
};

// The previews that open in the lightbox, in a message list or in
// one message's content.
export const LIGHTBOX_MEDIA_SELECTOR = [
    ".message-media-preview-image img:not(.emoji)",
    ".message-media-inline-image img",
    ".message-media-preview-video:not(.video-format-unsupported) video",
].join(", ");

// A YouTube link's start time, in seconds: "?t=90", "?start=90"
// or "?t=1h2m30s".
export function parse_youtube_start_time(url: string): number | undefined {
    let parsed;
    try {
        parsed = new URL(url, window.location.href);
    } catch {
        return undefined;
    }
    const t = parsed.searchParams.get("t") ?? parsed.searchParams.get("start");
    if (t === null) {
        return undefined;
    }
    if (is_numeric_string(t)) {
        return Number(t);
    }
    const match = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/.exec(t);
    if (match === null || t === "") {
        return undefined;
    }
    const [, hours = "0", minutes = "0", seconds = "0"] = match;
    return Number(hours) * 3600 + Number(minutes) * 60 + Number(seconds);
}

function embed_url_of(preview: Element, data_id: string, url: string): string | undefined {
    if (preview.classList.contains("youtube-video")) {
        const start = parse_youtube_start_time(url);
        const embed = `https://www.youtube.com/embed/${encodeURIComponent(data_id)}`;
        return start === undefined ? embed : `${embed}?start=${start}`;
    }
    if (preview.classList.contains("vimeo-video")) {
        return `https://player.vimeo.com/video/${encodeURIComponent(data_id)}`;
    }
    if (preview.classList.contains("embed-video")) {
        // data-id holds the server-sanitized player HTML. A data: URL
        // gives it an opaque origin, apart from this app's.
        return `data:text/html,${encodeURIComponent(
            "<!DOCTYPE html><style>iframe{position:absolute;left:0;top:0;width:100%;height:100%;box-sizing:border-box}</style>" +
                data_id,
        )}`;
    }
    return undefined;
}

// Safari shows HEIC images since version 17.
function supports_heic(user_agent: string): boolean {
    const version = /Version\/(\d+).* Safari\//.exec(user_agent)?.[1];
    return version !== undefined && !user_agent.includes("Chrome/") && Number(version) >= 17;
}

export function parse_lightbox_media(element: MediaElement): LightboxMedia | undefined {
    const preview = element.closest(`${IMAGE_WRAPPER_SELECTOR}, .message-media-preview-video`);
    if (preview === null) {
        return undefined;
    }
    const link = element.closest("a");
    const url = link?.getAttribute("href") ?? element.getAttribute("src") ?? "";
    const title = link?.getAttribute("title") ?? link?.getAttribute("aria-label") ?? url;
    const path = upload_path(url);
    const message_id = element.closest<HTMLElement>("[data-message-id]")?.dataset["messageId"];
    const media = {
        preview_src: undefined,
        preview_video_src: undefined,
        full_src: url,
        download_url: path === undefined ? undefined : upload_download_url(path),
        embed_url: undefined,
        url,
        title,
        // Now, as an edit draws the message's content again without it.
        message_id: message_id === undefined ? undefined : Number(message_id),
        is_in_dialog: element.closest("dialog") !== null,
        element,
    };

    if (element instanceof HTMLVideoElement) {
        return {
            ...media,
            kind: "video",
            preview_src: element.getAttribute("poster") ?? undefined,
            preview_video_src: element.getAttribute("src") ?? undefined,
        };
    }

    const preview_src = element.classList.contains("image-loading-placeholder")
        ? undefined
        : (element.getAttribute("src") ?? undefined);
    const data_id = link?.dataset["id"];
    const embed_url = data_id === undefined ? undefined : embed_url_of(preview, data_id, url);
    if (embed_url !== undefined) {
        return {...media, kind: "embed", preview_src, embed_url};
    }

    // An uploaded image that most browsers cannot show, such as HEIC,
    // has a transcoded copy beside its thumbnails.
    const thumbnail_path = upload_path(preview_src ?? "");
    const transcoded = element.dataset["transcodedImage"];
    const shows_original =
        element.dataset["originalContentType"] === "image/heic" &&
        supports_heic(navigator.userAgent);
    if (thumbnail_path !== undefined && transcoded !== undefined && !shows_original) {
        return {
            ...media,
            kind: "image",
            preview_src,
            full_src: with_thumbnail_name(thumbnail_path, transcoded),
        };
    }
    if (path !== undefined) {
        return {...media, kind: "image", preview_src};
    }
    // Other images show through the server's image proxy, as the
    // preview does, rather than from their own site.
    return {
        ...media,
        kind: "image",
        preview_src,
        full_src: element.dataset["srcFullsize"] ?? preview_src ?? url,
    };
}

// The size of the full image, which the server tells with an upload's
// preview. The lightbox gives the preview that size already, so that
// the image does not change its size once the full one loads.
export function full_image_size(media: LightboxMedia): {width: number; height: number} | undefined {
    const width = Number(media.element.getAttribute("width") ?? 0);
    const height = Number(media.element.getAttribute("height") ?? 0);
    return width > 0 && height > 0 ? {width, height} : undefined;
}

// The media around a preview, and that one's place in it: those of its
// feed, or else, as in a preview of a message, of its own content.
export function collect_lightbox_media(
    chosen: MediaElement,
    feed_media: readonly MediaElement[] = [],
): {
    media: LightboxMedia[];
    index: number;
} {
    const content = chosen.closest(".rendered-markdown");
    const own_media = content?.querySelectorAll<MediaElement>(LIGHTBOX_MEDIA_SELECTOR) ?? [chosen];
    const elements = feed_media.includes(chosen) ? feed_media : own_media;
    const media: LightboxMedia[] = [];
    let index = 0;
    for (const element of elements) {
        const parsed = parse_lightbox_media(element);
        if (parsed === undefined) {
            continue;
        }
        if (element === chosen) {
            index = media.length;
        }
        media.push(parsed);
    }
    return {media, index};
}

// The previewed image or video that a click in message content
// opens, if any.
export function clicked_lightbox_media(target: Element): MediaElement | undefined {
    const preview = target.closest(
        `${IMAGE_WRAPPER_SELECTOR}, .message-media-preview-video:not(.video-format-unsupported)`,
    );
    const element = preview?.querySelector("img:not(.emoji), video");
    return element instanceof HTMLImageElement || element instanceof HTMLVideoElement
        ? element
        : undefined;
}

// The name of the file at the end of a URL's path.
export function file_name(path: string): string {
    return robust_url_decode(path.slice(path.lastIndexOf("/") + 1));
}
