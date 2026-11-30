// Prepares server-rendered message HTML for display. Adapted from
// zulip/zulip's web/src/postprocess_content.ts and
// web/src/rendered_markdown.ts (Apache-2.0), for what stage one of
// this client shows.
//
// The server renders and sanitizes message content. We parse it in
// an inert <template>, so nothing in it loads or runs until it is
// processed, and insert the result into the page.

import {$t, intl} from "../i18n.ts";

import {emoji_code_to_text} from "./emoji.ts";

export type PostprocessContext = {
    current_user_id: number;
    // Whether the message mentions the current user, including
    // through a wildcard mention.
    is_mentioned: boolean;
    user_full_name: (user_id: number) => string | undefined;
    channel_color: (channel_id: number) => string | undefined;
};

export type UploadImage = {
    img: HTMLImageElement;
    // The path to ask a temporary URL for, such as
    // "/user_uploads/2/ab/xyz/photo.png".
    path: string;
};

export type ProcessedContent = {
    fragment: DocumentFragment;
    // Images of uploaded files. They have no source yet: uploads
    // need a temporary URL, since the browser sends no credentials
    // with an image request.
    upload_images: UploadImage[];
};

// Image previews are this many ems tall, as in Zulip with the
// default media preview size.
const MEDIA_PREVIEW_SIZE_EM = 10;

// Returns the path of the original uploaded file that a URL under
// /user_uploads/ points to, or undefined for any other URL. A
// thumbnail maps to its original, since only originals have
// temporary URLs.
export function upload_path(href: string): string | undefined {
    let url;
    try {
        url = new URL(href, window.location.href);
    } catch {
        return undefined;
    }
    if (url.origin !== window.location.origin) {
        return undefined;
    }
    const thumbnail = /^\/user_uploads\/thumbnail\/(.+)\/[^/]+$/.exec(url.pathname);
    if (thumbnail) {
        return `/user_uploads/${thumbnail[1]!}`;
    }
    const download = /^\/user_uploads\/download\/(.+)$/.exec(url.pathname);
    if (download) {
        return `/user_uploads/${download[1]!}`;
    }
    if (/^\/user_uploads\/\d+\//.test(url.pathname)) {
        return url.pathname;
    }
    return undefined;
}

function remove_scripts(content: DocumentFragment): void {
    for (const script of content.querySelectorAll("script")) {
        script.remove();
    }
    for (const element of content.querySelectorAll("*")) {
        for (const name of element.getAttributeNames()) {
            if (name.toLowerCase().startsWith("on")) {
                element.removeAttribute(name);
            }
        }
    }
}

function process_links(content: DocumentFragment): void {
    for (const link of content.querySelectorAll("a")) {
        const href = link.getAttribute("href");
        if (href === null) {
            continue;
        }
        let url;
        try {
            url = new URL(href, window.location.href);
        } catch {
            link.removeAttribute("href");
            link.removeAttribute("title");
            continue;
        }

        // eslint-disable-next-line no-script-url
        if (["data:", "javascript:", "vbscript:"].includes(url.protocol)) {
            link.removeAttribute("href");
            link.removeAttribute("title");
            continue;
        }

        // Links within the app, such as "#narrow/channel/9-Denmark",
        // navigate in place; every other link opens a new tab and
        // cannot reach this window.
        if (url.hash === "" || url.href !== new URL(url.hash, window.location.href).href) {
            link.setAttribute("target", "_blank");
            link.setAttribute("rel", "noopener noreferrer");
        } else {
            link.removeAttribute("target");
        }

        if (link.parentElement?.classList.contains("message_inline_image")) {
            link.classList.add("media-anchor-element");
            continue;
        }
        // The title always shows where a link goes, or the name of
        // the file it downloads.
        let title;
        let legacy_title;
        if (upload_path(href) === undefined) {
            title = url.href;
            legacy_title = href;
        } else {
            title = legacy_title = $t(
                {defaultMessage: "Download {filename}"},
                {
                    filename: decodeURIComponent(
                        url.pathname.slice(url.pathname.lastIndexOf("/") + 1),
                    ),
                },
            );
        }
        link.setAttribute(
            "title",
            ["", legacy_title].includes(link.title) ? title : `${title}\n${link.title}`,
        );
    }
}

function process_images(content: DocumentFragment): UploadImage[] {
    // Zulip's legacy class name covers both kinds of preview.
    for (const wrapper of content.querySelectorAll(".message_inline_image")) {
        wrapper.classList.replace(
            "message_inline_image",
            wrapper.querySelector("video") === null
                ? "message-media-preview-image"
                : "message-media-preview-video",
        );
    }

    const upload_images: UploadImage[] = [];
    for (const img of content.querySelectorAll("img")) {
        if (img.classList.contains("emoji")) {
            continue;
        }
        img.setAttribute("loading", "lazy");

        // Reserve the preview's space before it loads, so the feed
        // does not shift.
        const dimensions = /^(\d+)x(\d+)$/.exec(img.dataset["originalDimensions"] ?? "");
        if (dimensions) {
            const width = Number(dimensions[1]);
            const height = Number(dimensions[2]);
            if (width > 0 && height > 0) {
                img.setAttribute("width", String(width));
                img.setAttribute("height", String(height));
                img.style.setProperty("width", `${(MEDIA_PREVIEW_SIZE_EM * width) / height}em`);
                img.style.setProperty("aspect-ratio", `${width} / ${height}`);
            }
        }

        const src = img.getAttribute("src");
        const path = src === null ? undefined : upload_path(src);
        if (path !== undefined) {
            img.removeAttribute("src");
            img.classList.add("upload-image-loading");
            upload_images.push({img, path});
        }
    }
    return upload_images;
}

function process_mentions(content: DocumentFragment, context: PostprocessContext): void {
    for (const mention of content.querySelectorAll<HTMLElement>(".user-mention")) {
        const user_id = mention.dataset["userId"];
        if (user_id === "*") {
            if (context.is_mentioned) {
                mention.classList.add("user-mention-me");
            }
            continue;
        }
        if (user_id === undefined || !/^\d+$/.test(user_id)) {
            continue;
        }
        if (Number(user_id) === context.current_user_id) {
            mention.classList.add("user-mention-me");
        }
        // Show the user's current name.
        const full_name = context.user_full_name(Number(user_id));
        if (full_name !== undefined) {
            mention.textContent = mention.classList.contains("silent")
                ? full_name
                : `@${full_name}`;
        }
    }
    for (const mention of content.querySelectorAll(".topic-mention")) {
        if (context.is_mentioned) {
            mention.classList.add("user-mention-me");
        }
    }
}

function process_channel_links(content: DocumentFragment, context: PostprocessContext): void {
    for (const link of content.querySelectorAll<HTMLElement>("a.stream")) {
        const color = context.channel_color(Number(link.dataset["streamId"]));
        if (color !== undefined) {
            link.style.setProperty("--color-channel-link", color);
        }
    }
}

// A <time> in message content, such as "Wed, Jul 27, 2016, 1:30
// PM", in the user's time zone.
export function format_markdown_time(time: Date): string {
    return intl.formatDate(time, {
        weekday: "short",
        year: "numeric",
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
    });
}

function process_times(content: DocumentFragment): void {
    for (const time of content.querySelectorAll("time")) {
        const datetime = time.getAttribute("datetime");
        if (datetime === null) {
            continue;
        }
        const date = new Date(datetime);
        if (Number.isNaN(date.getTime())) {
            continue;
        }
        const wrapper = document.createElement("span");
        wrapper.className = "timestamp-content-wrapper";
        wrapper.textContent = format_markdown_time(date);
        time.replaceChildren(wrapper);
    }
}

function process_emoji(content: DocumentFragment): void {
    for (const emoji of content.querySelectorAll("span.emoji")) {
        const code = [...emoji.classList]
            .find((name) => name.startsWith("emoji-"))
            ?.slice("emoji-".length);
        const text = code === undefined ? undefined : emoji_code_to_text(code);
        if (text !== undefined) {
            emoji.textContent = text;
        }
    }
}

function process_spoilers(content: DocumentFragment): void {
    for (const header of content.querySelectorAll("div.spoiler-header")) {
        // A spoiler without a header gets a default one, so it can
        // be translated.
        if (header.innerHTML.trim().length === 0) {
            const text = document.createElement("p");
            text.textContent = $t({defaultMessage: "Spoiler"});
            header.append(text);
        }
        for (const text of header.querySelectorAll("p")) {
            text.classList.add("spoiler-header-text");
        }
        const button = document.createElement("span");
        button.className = "spoiler-button";
        button.setAttribute("aria-expanded", "false");
        const arrow = document.createElement("span");
        arrow.className = "spoiler-arrow";
        button.append(arrow);
        header.append(button);
    }
}

export function postprocess_content(html: string, context: PostprocessContext): ProcessedContent {
    const template = document.createElement("template");
    template.innerHTML = html;
    const content = template.content;

    remove_scripts(content);
    process_links(content);
    const upload_images = process_images(content);
    process_mentions(content, context);
    process_channel_links(content, context);
    process_times(content);
    process_emoji(content);
    process_spoilers(content);

    return {fragment: content, upload_images};
}

// Toggles a spoiler when its header is clicked. Returns whether the
// click was on a spoiler header.
export function toggle_spoiler(target: Element): boolean {
    const header = target.closest(".spoiler-header");
    const block = header?.closest(".spoiler-block");
    const spoiler_content = block?.querySelector(":scope > .spoiler-content");
    if (header === null || header === undefined || !spoiler_content) {
        return false;
    }
    const open = spoiler_content.classList.toggle("spoiler-content-open");
    spoiler_content.setAttribute("aria-hidden", String(!open));
    header.querySelector(".spoiler-button")?.setAttribute("aria-expanded", String(open));
    return true;
}
