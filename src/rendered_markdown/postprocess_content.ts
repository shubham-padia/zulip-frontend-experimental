// Prepares server-rendered message HTML for display. Adapted from
// zulip/zulip's web/src/postprocess_content.ts and
// web/src/rendered_markdown.ts (Apache-2.0), for what stage one of
// this client shows.
//
// The server renders and sanitizes message content. We parse it in
// an inert <template>, so nothing in it loads or runs until it is
// processed, and insert the result into the page.

import {image_emojiset, unicode_emoji_url} from "../emoji/emoji_images.ts";
import {$t, intl} from "../i18n.ts";
import {decode_hash_component} from "../narrow_url.ts";
import type {ChannelInfo} from "../state/types.ts";
import {escape_html} from "../util.ts";

import {highlight_alert_words} from "./alert_words.ts";
import {add_code_block_headers} from "./code_blocks.ts";
import {
    archive_icon,
    bot_icon,
    clock_icon,
    download_icon,
    globe_icon,
    lock_icon,
} from "./dom_icons.ts";
import {process_embeds} from "./embeds.ts";
import {process_file_links} from "./file_tiles.ts";
import {make_galleries, wrap_inline_images} from "./image_layout.ts";
import type {QuoteLink} from "./quotes.ts";
import {process_quotes} from "./quotes.ts";
import {animate_spoiler} from "./spoilers.ts";
import type {ImagePreviewSettings} from "./thumbnail.ts";
import {with_thumbnail_name} from "./thumbnail.ts";

// What a link to a channel shows of it.
export type LinkedChannel = Pick<
    ChannelInfo,
    "name" | "invite_only" | "is_web_public" | "is_archived"
>;

export type PostprocessContext = {
    current_user_id: number;
    // Whether the message's @all, @everyone or @channel mention, or
    // its @topic mention, notifies the current user.
    is_stream_wildcard_mentioned: boolean;
    is_topic_wildcard_mentioned: boolean;
    user_full_name: (user_id: number) => string | undefined;
    // The user with an email, for messages from before mentions held
    // the user's id.
    user_id_of_email?: (email: string) => number | undefined;
    // The user's picture, for the messages of theirs that are quoted.
    user_avatar_url?: (user_id: number) => string | undefined;
    // Whether to mark the user "(guest)", as the realm's
    // enable_guest_user_indicator setting asks.
    show_guest_indicator: (user_id: number) => boolean;
    // Whether the user is a bot, whose mentions end in a bot icon,
    // as in Zulip.
    is_bot?: (user_id: number) => boolean;
    // A user group's display name, and whether the current user is
    // in it, directly or through a subgroup.
    user_group: (group_id: number) => {name: string; has_current_user: boolean} | undefined;
    channel: (channel_id: number) => LinkedChannel | undefined;
    channel_color: (channel_id: number) => string | undefined;
    // The realm_empty_topic_display_name, such as "general chat".
    empty_topic_display_name: string;
    // The user's emoji set, such as "google" or "text".
    emojiset: string;
    // The user's twenty_four_hour_time setting.
    twenty_four_hour_time: boolean;
    // Which thumbnails image previews show.
    image_previews: ImagePreviewSettings;
    // The alert words to highlight, longest first: the user's alert
    // words if the server says the message has one, else none.
    alert_words?: readonly string[];
};

// An image or video of an uploaded file, waiting for its URL.
export type UploadMedia = {
    element: HTMLImageElement | HTMLVideoElement | HTMLAudioElement;
    attribute: "src" | "poster";
    // The path to ask a URL for, such as
    // "/user_uploads/thumbnail/2/ab/xyz/photo.png/840x560.webp".
    path: string;
    // For an animated image that shows a still thumbnail until
    // hovered, as the user's setting says: the animated thumbnail's
    // path.
    animated_path?: string;
};

export type ProcessedContent = {
    fragment: DocumentFragment;
    // Uploaded images and videos. They have no source yet: the
    // browser sends no credentials with a media request, so each
    // loads through a blob URL from get_upload_url.
    upload_media: UploadMedia[];
    // The links to quoted messages, which show the message's time.
    quote_links: QuoteLink[];
};

// Returns the path of a URL under /user_uploads/ on this server,
// such as an original file, its thumbnail or its download link, or
// undefined for any other URL.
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
    if (/^\/user_uploads\/(?:(?:thumbnail|download)\/)?\d+\//.test(url.pathname)) {
        return url.pathname;
    }
    return undefined;
}

// What wraps an image: a preview of a linked image, or an image of
// the message's own.
export const IMAGE_WRAPPER_SELECTOR = ".message-media-preview-image, .message-media-inline-image";

// As Zulip, a numbered list leaves room for its longest number, so
// that the numbers line up with the text around the list.
function process_numbered_lists(content: DocumentFragment): void {
    for (const list of content.querySelectorAll("ol")) {
        const last_number = list.start + list.children.length - 1;
        list.style.setProperty("--list-number-length", String(String(last_number).length));
    }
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

        if (link.parentElement?.matches(".message_inline_image, .message-media-inline-image")) {
            link.classList.add("media-anchor-element");
            // The link's name for screen readers: its title, as in the
            // web app, or else its file or address.
            const name = upload_path(href) === undefined ? url.href : file_name_of(url);
            const label = link.title === "" ? name : link.title;
            link.setAttribute("aria-label", label);
            // The app's own tooltip takes the place of the browser's.
            link.removeAttribute("title");
            link.dataset["tooltip"] = label;
            link.dataset["tooltipNote"] = $t({defaultMessage: "Click to view or download."});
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
                    filename: file_name_of(url),
                },
            );
        }
        link.setAttribute(
            "title",
            ["", legacy_title].includes(link.title) ? title : `${title}\n${link.title}`,
        );
    }
}

function file_name_of(url: URL): string {
    return decodeURIComponent(url.pathname.slice(url.pathname.lastIndexOf("/") + 1));
}

function take_upload_source(
    element: HTMLImageElement | HTMLVideoElement | HTMLAudioElement,
    attribute: "src" | "poster",
    upload_media: UploadMedia[],
): UploadMedia | undefined {
    const source = element.getAttribute(attribute);
    const path = source === null ? undefined : upload_path(source);
    if (path === undefined) {
        return undefined;
    }
    element.removeAttribute(attribute);
    element.classList.add("upload-media-loading");
    const media = {element, attribute, path};
    upload_media.push(media);
    return media;
}

// An audio file gets the browser's player and a download button, as
// Zulip's markdown_audio.hbs. The button is a link to the file, so
// it opens as other upload links do.
function process_audio(content: DocumentFragment): void {
    for (const audio of content.querySelectorAll("audio")) {
        const source = audio.getAttribute("src");
        audio.setAttribute("controls", "");
        audio.setAttribute("preload", "metadata");
        audio.classList.add("media-audio-element");
        const wrapper = document.createElement("span");
        wrapper.className = "media-audio-wrapper";
        audio.replaceWith(wrapper);
        wrapper.append(audio);
        if (source === null) {
            continue;
        }
        const download = document.createElement("a");
        download.className = "media-audio-download";
        download.setAttribute("href", source);
        download.setAttribute("download", "");
        download.setAttribute("aria-label", $t({defaultMessage: "Download"}));
        download.append(download_icon());
        wrapper.append(download);
    }
}

function process_media(
    content: DocumentFragment,
    image_previews: ImagePreviewSettings,
): UploadMedia[] {
    // Zulip's legacy class name covers both kinds of preview.
    for (const wrapper of content.querySelectorAll(".message_inline_image")) {
        wrapper.classList.replace(
            "message_inline_image",
            wrapper.querySelector("video") === null
                ? "message-media-preview-image"
                : "message-media-preview-video",
        );
    }

    // Older messages have YouTube's smallest preview, which is blurry
    // at the size we show it.
    for (const wrapper of content.querySelectorAll(".youtube-video")) {
        const img = wrapper.querySelector("img");
        const source = img?.getAttribute("src") ?? "";
        img?.setAttribute("src", source.replace(/\/default\.jpg$/, "/mqdefault.jpg"));
    }

    const upload_media: UploadMedia[] = [];
    for (const img of content.querySelectorAll("img")) {
        if (img.classList.contains("emoji")) {
            continue;
        }
        img.setAttribute("loading", "lazy");
        // The link around the image has its name.
        if (!img.hasAttribute("alt")) {
            img.alt = "";
        }

        // Reserve the preview's space before it loads, so the feed
        // does not shift.
        const dimensions = /^(\d+)x(\d+)$/.exec(img.dataset["originalDimensions"] ?? "");
        if (dimensions) {
            const width = Number(dimensions[1]);
            const height = Number(dimensions[2]);
            if (width > 0 && height > 0) {
                img.setAttribute("width", String(width));
                img.setAttribute("height", String(height));
                // As tall as previews are, unless the image is smaller.
                const width_em = (image_previews.size_em * width) / height;
                img.style.setProperty("width", `min(${width_em}em, ${width}px)`);
                img.style.setProperty("aspect-ratio", `${width} / ${height}`);
            }
        }

        // As Zulip, a thumbnail shows in the format Zulip's
        // thumbnail.ts prefers. An animated image plays, or shows
        // its still thumbnail with a play button, as the user's
        // web_animate_image_previews setting says. The link around
        // it goes to the original.
        const media = take_upload_source(img, "src", upload_media);
        const {formats, animate, is_mobile} = image_previews;
        if (
            media !== undefined &&
            formats !== undefined &&
            media.path.startsWith("/user_uploads/thumbnail/")
        ) {
            const is_animated = img.dataset["animated"] === "true";
            // Hovering is impossible on mobile web, so there
            // "on_hover" plays animated images.
            const plays =
                is_animated && (animate === "always" || (animate === "on_hover" && is_mobile));
            media.path = with_thumbnail_name(
                media.path,
                plays ? formats.animated : formats.preferred,
            );
            if (is_animated && !plays) {
                img.closest(IMAGE_WRAPPER_SELECTOR)?.classList.add("message-media-animated-still");
                if (animate === "on_hover") {
                    media.animated_path = with_thumbnail_name(media.path, formats.animated);
                }
            }
        }
    }
    for (const video of content.querySelectorAll("video")) {
        take_upload_source(video, "src", upload_media);
        take_upload_source(video, "poster", upload_media);
    }
    for (const audio of content.querySelectorAll("audio")) {
        take_upload_source(audio, "src", upload_media);
    }
    return upload_media;
}

// In a search's results, the server marks what matched. Text with such
// a mark stays as it is, as in Zulip, rather than getting the current
// name.
function has_search_highlight(element: Element): boolean {
    return element.querySelector(".highlight") !== null;
}

// Gives the mentions of old messages, which name their user by email,
// the user's id.
function add_mention_user_ids(content: DocumentFragment, context: PostprocessContext): void {
    for (const mention of content.querySelectorAll<HTMLElement>(
        ".user-mention[data-user-email]:not([data-user-id])",
    )) {
        const email = mention.dataset["userEmail"] ?? "";
        const user_id = email === "*" ? email : context.user_id_of_email?.(email);
        if (user_id !== undefined) {
            mention.dataset["userId"] = String(user_id);
        }
    }
}

function process_mentions(content: DocumentFragment, context: PostprocessContext): void {
    add_mention_user_ids(content, context);
    for (const mention of content.querySelectorAll<HTMLElement>(".user-mention")) {
        const user_id = mention.dataset["userId"];
        if (user_id === "*") {
            if (context.is_stream_wildcard_mentioned) {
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
        if (has_search_highlight(mention)) {
            continue;
        }
        // Show the user's current name.
        const full_name = context.user_full_name(Number(user_id));
        if (full_name === undefined) {
            continue;
        }
        const silent = mention.classList.contains("silent");
        if (context.show_guest_indicator(Number(user_id))) {
            mention.textContent = silent
                ? $t({defaultMessage: "{name} (guest)"}, {name: full_name})
                : $t({defaultMessage: "@{name} (guest)"}, {name: full_name});
        } else {
            mention.textContent = silent ? full_name : `@${full_name}`;
        }
        if (context.is_bot?.(Number(user_id)) === true) {
            const icon = bot_icon();
            icon.setAttribute("aria-hidden", "false");
            icon.setAttribute("role", "img");
            icon.setAttribute("aria-label", $t({defaultMessage: "Bot"}));
            mention.append(icon);
        }
    }
    for (const mention of content.querySelectorAll(".topic-mention")) {
        if (context.is_topic_wildcard_mentioned) {
            mention.classList.add("user-mention-me");
        }
    }
    for (const mention of content.querySelectorAll<HTMLElement>(".user-group-mention")) {
        const group_id = mention.dataset["userGroupId"];
        const group =
            group_id === undefined || !/^\d+$/.test(group_id)
                ? undefined
                : context.user_group(Number(group_id));
        if (group === undefined) {
            continue;
        }
        if (group.has_current_user) {
            mention.classList.add("user-mention-me");
        }
        if (has_search_highlight(mention)) {
            continue;
        }
        // Show the group's current name.
        mention.textContent = mention.classList.contains("silent") ? group.name : `@${group.name}`;
    }
}

// A link to a topic or a message, such as
// "/#narrow/channel/9-Denmark/topic/lunch/near/12": its channel id
// and encoded topic.
const TOPIC_LINK_HASH = /#narrow\/(?:channel|stream)\/(\d+)(?:-[^/]*)?\/(?:topic|subject)\/([^/]*)/;

function topic_of_link(href: string): string | undefined {
    const encoded = TOPIC_LINK_HASH.exec(href)?.[2];
    if (encoded === undefined) {
        return undefined;
    }
    try {
        return decode_hash_component(encoded);
    } catch {
        return undefined;
    }
}

// The icon of a channel that is not an ordinary public one, as
// ChannelIcon in src/icons.tsx.
function channel_privacy_icon(channel: LinkedChannel): SVGSVGElement | undefined {
    if (channel.is_archived) {
        return archive_icon();
    }
    if (channel.invite_only) {
        return lock_icon();
    }
    return channel.is_web_public ? globe_icon() : undefined;
}

// A channel's name in a link. As in Zulip, an icon says that the
// channel is private, web-public or archived; the "#" it replaces
// stays in the text, for copying and for screen readers.
function linked_channel_name(channel: LinkedChannel): string | Node {
    const icon = channel_privacy_icon(channel);
    if (icon === undefined) {
        return `#${channel.name}`;
    }
    const hash = document.createElement("span");
    hash.className = "visually-hidden";
    hash.textContent = "#";
    const name = document.createElement("span");
    name.className = "channel-link-name-with-icon";
    name.append(icon, hash, channel.name);
    return name;
}

// Channel, topic and message links take their channel's color and
// show the channel's current name and privacy, as Zulip's
// rendered_markdown.ts does.
function process_channel_links(content: DocumentFragment, context: PostprocessContext): void {
    for (const link of content.querySelectorAll<HTMLElement>(
        "a.stream, a.stream-topic, a.message-link",
    )) {
        const href = link.getAttribute("href") ?? "";
        const channel_id = Number(link.dataset["streamId"] ?? TOPIC_LINK_HASH.exec(href)?.[1]);
        const color = context.channel_color(channel_id);
        if (color !== undefined) {
            link.style.setProperty("--color-channel-link", color);
        }
        const channel = context.channel(channel_id);
        if (channel === undefined || has_search_highlight(link)) {
            continue;
        }
        if (link.classList.contains("stream")) {
            link.replaceChildren(linked_channel_name(channel));
            continue;
        }
        const topic = topic_of_link(href);
        if (topic === undefined) {
            continue;
        }
        let topic_name: Node;
        if (topic === "") {
            const empty_topic = document.createElement("span");
            empty_topic.className = "empty-topic-display";
            empty_topic.textContent = context.empty_topic_display_name;
            topic_name = empty_topic;
        } else {
            // As in Zulip, the topic shows the message's alert words.
            const topic_html = document.createElement("template");
            topic_html.innerHTML = highlight_alert_words(
                escape_html(topic),
                context.alert_words ?? [],
            );
            topic_name = topic_html.content;
        }
        link.replaceChildren(linked_channel_name(channel), " > ", topic_name);
        if (link.classList.contains("message-link")) {
            link.append(" @ 💬");
        }
    }
}

// A <time> in message content, such as "Wed, Jul 27, 2016, 1:30
// PM" or "Wed, Jul 27, 2016, 13:30", in the user's time zone, as
// Zulip's timerender.format_markdown_time.
export function format_markdown_time(time: Date, twenty_four_hour_time: boolean): string {
    return intl.formatDate(time, {
        weekday: "short",
        year: "numeric",
        month: "short",
        day: "numeric",
        ...(twenty_four_hour_time
            ? {hourCycle: "h23", hour: "2-digit", minute: "2-digit"}
            : {hourCycle: "h12", hour: "numeric", minute: "2-digit"}),
    });
}

// Making a formatter is slow, and every message has a time.
const time_zone_formatters = new Map<string, Intl.DateTimeFormat>();
function time_zone_formatter(time_zone_name: "short" | "longOffset"): Intl.DateTimeFormat {
    const key = `${intl.locale}:${time_zone_name}`;
    const formatter =
        time_zone_formatters.get(key) ??
        new Intl.DateTimeFormat(intl.locale, {timeZoneName: time_zone_name});
    time_zone_formatters.set(key, formatter);
    return formatter;
}

// The user's time zone at a time, as Zulip's
// timerender.get_tz_with_UTC_offset: "IST (UTC+05:30)", "(UTC+02:00)"
// where the locale has no short name for it, or "UTC".
export function time_zone_with_utc_offset(time: Date): string {
    const part = (time_zone_name: "short" | "longOffset"): string =>
        time_zone_formatter(time_zone_name)
            .formatToParts(time)
            .find(({type}) => type === "timeZoneName")?.value ?? "";
    const short_name = part("short");
    const offset = part("longOffset");
    if (short_name === "UTC" || offset === "GMT") {
        return "UTC";
    }
    const utc_offset = `(${offset.replace(/^GMT/, "UTC")})`;
    return /^(?:GMT|UTC)[+-]/.test(short_name) || short_name === ""
        ? utc_offset
        : `${short_name} ${utc_offset}`;
}

function process_times(content: DocumentFragment, twenty_four_hour_time: boolean): void {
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
        wrapper.append(clock_icon(), format_markdown_time(date, twenty_four_hour_time));
        time.replaceChildren(wrapper);
        time.dataset["tooltip"] = $t({
            defaultMessage: "Everyone sees this in their own time zone.",
        });
        time.dataset["tooltipNote"] = $t(
            {defaultMessage: "Your time zone: {time_zone}"},
            {time_zone: time_zone_with_utc_offset(date)},
        );
    }
    // Old messages have the server's note about a time it could not
    // read, in English.
    for (const error of content.querySelectorAll("span.timestamp-error")) {
        const timestamp = /^Invalid time format: (.*)$/.exec(error.textContent)?.[1];
        if (timestamp !== undefined) {
            error.textContent = $t(
                {defaultMessage: "Invalid time format: {timestamp}"},
                {timestamp},
            );
        }
    }
}

function process_emoji(content: DocumentFragment, emojiset: string): void {
    // With the "text" emoji set, every emoji, including custom ones,
    // shows as its name, as in Zulip.
    if (emojiset === "text") {
        for (const emoji of content.querySelectorAll(".emoji")) {
            emoji.replaceWith(`:${emoji.getAttribute("title") ?? ""}:`);
        }
        return;
    }
    // Unicode emoji show as their image in the user's emoji set, as
    // Zulip's sprite sheets show them. Their name, the span's text,
    // stays as the image's alternative text.
    for (const emoji of content.querySelectorAll("span.emoji")) {
        const code = [...emoji.classList]
            .find((name) => name.startsWith("emoji-"))
            ?.slice("emoji-".length);
        const url =
            code === undefined ? undefined : unicode_emoji_url(code, image_emojiset(emojiset));
        if (url === undefined) {
            continue;
        }
        // The fragment's own document keeps the image from loading
        // before it is shown.
        const img = emoji.ownerDocument.createElement("img");
        img.className = emoji.className;
        img.src = url;
        img.alt = emoji.textContent;
        emoji.replaceWith(img);
    }
    // As in Zulip, the tooltip enlarges the emoji and gives the name to
    // type for it, in place of the browser's own tooltip.
    for (const img of content.querySelectorAll<HTMLImageElement>("img.emoji[alt]")) {
        img.removeAttribute("title");
        img.dataset["tooltip"] = img.alt;
        img.dataset["tooltipEmoji"] = "";
    }
}

// As Zulip, a message of nothing but emoji shows them larger.
function process_emoji_only_message(content: DocumentFragment): void {
    const paragraph = content.firstElementChild;
    if (
        content.childElementCount === 1 &&
        paragraph?.tagName === "P" &&
        paragraph.childElementCount > 0 &&
        [...paragraph.childNodes].every((node) =>
            node instanceof Element
                ? node.classList.contains("emoji")
                : node.textContent?.trim() === "",
        )
    ) {
        paragraph.classList.add("emoji-only");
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
        // The header opens and closes the spoiler, by mouse or
        // keyboard.
        header.setAttribute("role", "button");
        header.setAttribute("tabindex", "0");
        header.setAttribute("aria-expanded", "false");
        const arrow = document.createElement("span");
        arrow.className = "spoiler-arrow";
        arrow.setAttribute("aria-hidden", "true");
        header.append(arrow);
    }
}

export function postprocess_content(html: string, context: PostprocessContext): ProcessedContent {
    const template = document.createElement("template");
    template.innerHTML = highlight_alert_words(html, context.alert_words ?? []);
    const content = template.content;

    remove_scripts(content);
    process_numbered_lists(content);
    process_audio(content);
    wrap_inline_images(content);
    process_links(content);
    process_file_links(content, upload_path);
    const upload_media = process_media(content, context.image_previews);
    process_mentions(content, context);
    process_channel_links(content, context);
    const quote_links = process_quotes(content, context);
    process_times(content, context.twenty_four_hour_time);
    process_emoji(content, context.emojiset);
    process_emoji_only_message(content);
    process_spoilers(content);
    add_code_block_headers(content);
    process_embeds(content);
    make_galleries(content);

    return {fragment: content, upload_media, quote_links};
}

// Toggles a spoiler when its header is clicked, except on a link in
// the header. Returns whether the spoiler was toggled.
export function toggle_spoiler(target: Element): boolean {
    const header = target.closest(".spoiler-header");
    const block = header?.closest(".spoiler-block");
    const spoiler_content = block?.querySelector<HTMLElement>(":scope > .spoiler-content");
    if (header === null || header === undefined || !spoiler_content) {
        return false;
    }
    if (target.closest(".spoiler-header a") !== null) {
        return false;
    }
    const open = spoiler_content.classList.toggle("spoiler-content-open");
    spoiler_content.setAttribute("aria-hidden", String(!open));
    header.setAttribute("aria-expanded", String(open));
    animate_spoiler(spoiler_content, open);
    return true;
}
