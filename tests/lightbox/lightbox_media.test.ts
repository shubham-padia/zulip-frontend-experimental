// @vitest-environment jsdom

import {afterEach, describe, expect, it, vi} from "vitest";

import {
    clicked_lightbox_media,
    collect_lightbox_media,
    full_image_size,
    parse_lightbox_media,
    parse_youtube_start_time,
} from "../../src/lightbox/lightbox_media.ts";

afterEach(() => {
    document.body.replaceChildren();
});

function content(html: string): HTMLElement {
    const root = document.createElement("div");
    root.className = "rendered-markdown";
    root.innerHTML = html;
    document.body.append(root);
    return root;
}

function first_media(html: string): HTMLImageElement | HTMLVideoElement {
    return clicked_lightbox_media(content(html).querySelector(".media-anchor-element, video")!)!;
}

describe("parse_youtube_start_time", () => {
    it("reads seconds and h/m/s times", () => {
        expect(parse_youtube_start_time("https://youtu.be/x?t=90")).toBe(90);
        expect(parse_youtube_start_time("https://www.youtube.com/watch?v=x&start=5")).toBe(5);
        expect(parse_youtube_start_time("https://youtu.be/x?t=1h2m30s")).toBe(3750);
        expect(parse_youtube_start_time("https://youtu.be/x?t=2m")).toBe(120);
    });

    it("ignores missing and malformed times", () => {
        expect(parse_youtube_start_time("https://youtu.be/x")).toBeUndefined();
        expect(parse_youtube_start_time("https://youtu.be/x?t=soon")).toBeUndefined();
        expect(parse_youtube_start_time("https://youtu.be/x?t=")).toBeUndefined();
        expect(parse_youtube_start_time("http://[")).toBeUndefined();
    });
});

describe("full_image_size", () => {
    const size_of = (attributes: string): ReturnType<typeof full_image_size> =>
        full_image_size(
            parse_lightbox_media(
                first_media(
                    `<div class="message-media-preview-image"><a class="media-anchor-element" href="/user_uploads/2/ab/photo.png"><img ${attributes}></a></div>`,
                ),
            )!,
        );

    it("is what the preview says of the full image, if anything", () => {
        expect(size_of('width="1200" height="760"')).toEqual({width: 1200, height: 760});
        document.body.replaceChildren();
        expect(size_of("")).toBeUndefined();
    });
});

describe("parse_lightbox_media", () => {
    it("reads an uploaded image, to load its original", () => {
        const img = first_media(
            '<div class="message-media-preview-image"><a class="media-anchor-element" href="/user_uploads/2/ab/photo.png" title="photo.png"><img src="/user_uploads/thumbnail/2/ab/photo.png/840x560.webp"></a></div>',
        );
        expect(parse_lightbox_media(img)).toMatchObject({
            kind: "image",
            preview_src: "/user_uploads/thumbnail/2/ab/photo.png/840x560.webp",
            full_src: "/user_uploads/2/ab/photo.png",
            download_url: "/user_uploads/download/2/ab/photo.png",
            title: "photo.png",
            url: "/user_uploads/2/ab/photo.png",
        });
    });

    it("shows the transcoded copy of an image browsers cannot show", () => {
        const img = first_media(
            '<div class="message-media-preview-image"><a class="media-anchor-element" href="/user_uploads/2/ab/photo.heic"><img data-transcoded-image="full.webp" src="/user_uploads/thumbnail/2/ab/photo.heic/840x560.webp"></a></div>',
        );
        expect(parse_lightbox_media(img)).toMatchObject({
            full_src: "/user_uploads/thumbnail/2/ab/photo.heic/full.webp",
            // As Zulip, the original file.
            url: "/user_uploads/2/ab/photo.heic",
            download_url: "/user_uploads/download/2/ab/photo.heic",
            title: "/user_uploads/2/ab/photo.heic",
        });
    });

    it("shows an original HEIC image where the browser can", () => {
        const user_agent = vi.spyOn(navigator, "userAgent", "get");
        const full_src_in = (version: string): string | undefined => {
            user_agent.mockReturnValue(
                `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) ${version} Safari/605.1.15`,
            );
            const img = first_media(
                '<div class="message-media-preview-image"><a class="media-anchor-element" href="/user_uploads/2/ab/photo.heic"><img data-original-content-type="image/heic" data-transcoded-image="full.webp" src="/user_uploads/thumbnail/2/ab/photo.heic/840x560.webp"></a></div>',
            );
            return parse_lightbox_media(img)?.full_src;
        };
        expect(full_src_in("Version/17.4")).toBe("/user_uploads/2/ab/photo.heic");
        const transcoded = "/user_uploads/thumbnail/2/ab/photo.heic/full.webp";
        expect(full_src_in("Version/16.6")).toBe(transcoded);
        expect(full_src_in("Chrome/140.0.0.0")).toBe(transcoded);
        user_agent.mockRestore();
    });

    it("shows other images through the image proxy, as their preview does", () => {
        const img = first_media(
            '<div class="message-media-preview-image"><a class="media-anchor-element" href="https://example.com/cat.png"><img src="/external_content/abc/def"></a></div>',
        );
        expect(parse_lightbox_media(img)).toMatchObject({
            kind: "image",
            full_src: "/external_content/abc/def",
            download_url: undefined,
        });
        const fullsize = first_media(
            '<div class="message-media-preview-image"><a class="media-anchor-element" href="https://example.com/cat.png"><img src="/external_content/small" data-src-fullsize="/external_content/full"></a></div>',
        );
        expect(parse_lightbox_media(fullsize)?.full_src).toBe("/external_content/full");
    });

    it("skips the loading placeholder as a preview", () => {
        const img = first_media(
            '<div class="message-media-preview-image"><a class="media-anchor-element" href="/user_uploads/2/ab/photo.png"><img class="image-loading-placeholder" src="/static/images/loading/loader-black.svg"></a></div>',
        );
        expect(parse_lightbox_media(img)?.preview_src).toBeUndefined();
    });

    it("reads uploaded and linked videos", () => {
        const video = first_media(
            '<div class="message-media-preview-video"><a href="/user_uploads/2/ab/clip.mp4"><video poster="/user_uploads/2/ab/clip.png"></video></a></div>',
        );
        expect(parse_lightbox_media(video)).toMatchObject({
            kind: "video",
            preview_src: "/user_uploads/2/ab/clip.png",
            full_src: "/user_uploads/2/ab/clip.mp4",
        });
        document.body.replaceChildren();
        const linked = first_media(
            '<div class="message-media-preview-video"><a href="https://example.com/clip.mp4"><video></video></a></div>',
        );
        expect(parse_lightbox_media(linked)).toMatchObject({
            preview_src: undefined,
            full_src: "https://example.com/clip.mp4",
        });
    });

    it("embeds YouTube, Vimeo and other video players", () => {
        const youtube = first_media(
            '<div class="youtube-video message-media-preview-image"><a class="media-anchor-element" data-id="dQw4w9WgXcQ" href="https://www.youtube.com/watch?v=dQw4w9WgXcQ&amp;t=42"><img src="https://i.ytimg.com/vi/dQw4w9WgXcQ/mqdefault.jpg"></a></div>',
        );
        expect(parse_lightbox_media(youtube)).toMatchObject({
            kind: "embed",
            embed_url: "https://www.youtube.com/embed/dQw4w9WgXcQ?start=42",
        });
        document.body.replaceChildren();
        const youtube_from_start = first_media(
            '<div class="youtube-video message-media-preview-image"><a class="media-anchor-element" data-id="abc" href="https://youtu.be/abc"><img src="x.jpg"></a></div>',
        );
        expect(parse_lightbox_media(youtube_from_start)?.embed_url).toBe(
            "https://www.youtube.com/embed/abc",
        );
        document.body.replaceChildren();
        const vimeo = first_media(
            '<div class="vimeo-video message-media-preview-image"><a class="media-anchor-element" data-id="123" href="https://vimeo.com/123"><img src="x.jpg"></a></div>',
        );
        expect(parse_lightbox_media(vimeo)?.embed_url).toBe("https://player.vimeo.com/video/123");
        document.body.replaceChildren();
        const other = first_media(
            '<div class="embed-video message-media-preview-image"><a class="media-anchor-element" data-id="&lt;iframe src=&quot;https://player.example/1&quot;&gt;&lt;/iframe&gt;" href="https://example.com/1"><img src="x.jpg"></a></div>',
        );
        const embed_url = parse_lightbox_media(other)!.embed_url!;
        expect(embed_url.startsWith("data:text/html,")).toBe(true);
        expect(decodeURIComponent(embed_url)).toContain(
            '<iframe src="https://player.example/1"></iframe>',
        );
    });

    it("shows the preview of a player that it does not know", () => {
        const media = parse_lightbox_media(
            first_media(
                '<div class="message-media-preview-image"><a class="media-anchor-element" data-id="x" href="https://video.example.com/1"><img src="/external_content/1"></a></div>',
            ),
        );
        expect(media).toMatchObject({kind: "image", full_src: "/external_content/1"});
    });

    it("ignores images outside previews", () => {
        const img = document.createElement("img");
        expect(parse_lightbox_media(img)).toBeUndefined();
        expect(collect_lightbox_media(img)).toEqual({media: [], index: 0});
    });
});

describe("clicked_lightbox_media", () => {
    it("finds the preview's media, but not emoji or unplayable videos", () => {
        const root = content(
            '<p><img class="emoji" src="/e.png"></p><div class="message-media-preview-video video-format-unsupported"><a><video></video></a></div>',
        );
        expect(clicked_lightbox_media(root.querySelector(".emoji")!)).toBeUndefined();
        expect(clicked_lightbox_media(root.querySelector("video")!)).toBeUndefined();
    });
});

describe("collect_lightbox_media", () => {
    it("lists images in the text with previews of links", () => {
        const root = content(
            '<p><span class="message-media-inline-image"><a href="/user_uploads/2/a/1.png"><img src="/user_uploads/thumbnail/2/a/1.png/840x560.webp"></a></span></p><div class="message-media-preview-image"><a href="/user_uploads/2/a/2.png"><img src="/user_uploads/thumbnail/2/a/2.png/840x560.webp"></a></div>',
        );
        const img = root.querySelector("img")!;
        expect(clicked_lightbox_media(img)).toBe(img);
        const {media, index} = collect_lightbox_media(img);
        expect(media.map((item) => item.full_src)).toEqual([
            "/user_uploads/2/a/1.png",
            "/user_uploads/2/a/2.png",
        ]);
        expect(index).toBe(0);
    });

    it("lists the media of the whole message feed", () => {
        const feed = document.createElement("div");
        feed.className = "message-feed";
        feed.innerHTML =
            '<div class="rendered-markdown"><div class="message-media-preview-image"><a href="/user_uploads/2/a/1.png"><img src="/user_uploads/thumbnail/2/a/1.png/840x560.webp"></a></div></div><div class="rendered-markdown"><p><img class="emoji" src="/e.png"></p><div class="message-media-preview-image"><a href="/user_uploads/2/a/2.png"><img src="/user_uploads/thumbnail/2/a/2.png/840x560.webp"></a></div><div class="message-media-preview-video video-format-unsupported"><a href="/user_uploads/2/a/3.mov"><video></video></a></div></div>';
        document.body.append(feed);
        const [, second] = feed.querySelectorAll<HTMLImageElement>("img:not(.emoji)");
        const {media, index} = collect_lightbox_media(second!);
        expect(media.map((item) => item.url)).toEqual([
            "/user_uploads/2/a/1.png",
            "/user_uploads/2/a/2.png",
        ]);
        expect(index).toBe(1);
    });

    it("lists one message's media outside the feed, such as in a preview", () => {
        const root = content(
            '<div class="message-media-preview-image"><a href="/user_uploads/2/a/1.png"><img src="/user_uploads/thumbnail/2/a/1.png/840x560.webp"></a></div>',
        );
        const {media, index} = collect_lightbox_media(root.querySelector("img")!);
        expect(media).toHaveLength(1);
        expect(index).toBe(0);
    });

    it("shows a lone image that is in no content", () => {
        const preview = document.createElement("div");
        preview.className = "message-media-preview-image";
        preview.innerHTML =
            '<a href="/user_uploads/2/a/1.png"><img src="/user_uploads/thumbnail/2/a/1.png/840x560.webp"></a>';
        const {media} = collect_lightbox_media(preview.querySelector("img")!);
        expect(media).toHaveLength(1);
    });
});
