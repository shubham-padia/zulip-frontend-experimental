// @vitest-environment jsdom

import {afterEach, describe, expect, it, vi} from "vitest";

import {emoji_code_to_text} from "../../src/rendered_markdown/emoji.ts";
import {
    format_markdown_time,
    postprocess_content,
    time_zone_with_utc_offset,
    toggle_spoiler,
    upload_path,
} from "../../src/rendered_markdown/postprocess_content.ts";
import type {
    LinkedChannel,
    PostprocessContext,
} from "../../src/rendered_markdown/postprocess_content.ts";

const denmark: LinkedChannel = {
    name: "Denmark",
    invite_only: false,
    is_web_public: false,
    is_archived: false,
};

const context: PostprocessContext = {
    current_user_id: 11,
    is_stream_wildcard_mentioned: false,
    is_topic_wildcard_mentioned: false,
    user_full_name: (user_id) => new Map([[8, "King Hamlet"]]).get(user_id),
    show_guest_indicator: () => false,
    user_group: (group_id) =>
        new Map([
            [3, {name: "support", has_current_user: true}],
            [4, {name: "Everyone except guests", has_current_user: false}],
        ]).get(group_id),
    channel: (channel_id) => (channel_id === 9 ? denmark : undefined),
    channel_color: (channel_id) => (channel_id === 9 ? "#76ce90" : undefined),
    empty_topic_display_name: "general chat",
    twenty_four_hour_time: false,
    emojiset: "google",
    image_previews: {
        formats: {preferred: "840x560.webp", animated: "840x560-anim.webp"},
        animate: "on_hover",
        is_mobile: false,
        size_em: 10,
    },
};

// The uploaded files that the content's images, videos and audio load.
function media_upload_paths(root: ParentNode): string[] {
    return ["img", "video", "audio"]
        .flatMap((tag) => [...root.querySelectorAll(tag)])
        .flatMap((element) => [element.getAttribute("src"), element.getAttribute("poster")])
        .filter((url) => url !== null)
        .filter((url) => url.startsWith("/user_uploads/"));
}

function process(
    html: string,
    fields: Partial<PostprocessContext> = {},
): {root: HTMLElement; upload_paths: string[]} {
    const {fragment} = postprocess_content(html, {...context, ...fields});
    const root = document.createElement("div");
    root.append(fragment);
    return {root, upload_paths: media_upload_paths(root)};
}

describe("emoji_code_to_text", () => {
    it("turns code points into text", () => {
        expect(emoji_code_to_text("1f44d")).toBe("👍");
        expect(emoji_code_to_text("1f468-200d-1f4bb")).toBe("👨‍💻");
    });

    it("rejects names that are not code points", () => {
        expect(emoji_code_to_text("zulip")).toBeUndefined();
        expect(emoji_code_to_text("")).toBeUndefined();
        expect(emoji_code_to_text("ffffff")).toBeUndefined();
    });
});

describe("upload_path", () => {
    it("finds the path of an upload URL", () => {
        expect(upload_path("/user_uploads/2/ab/xyz/photo.png")).toBe(
            "/user_uploads/2/ab/xyz/photo.png",
        );
        expect(upload_path(`${window.location.origin}/user_uploads/2/ab/xyz/a.pdf`)).toBe(
            "/user_uploads/2/ab/xyz/a.pdf",
        );
        expect(upload_path("/user_uploads/thumbnail/2/ab/xyz/photo.png/840x560.webp")).toBe(
            "/user_uploads/thumbnail/2/ab/xyz/photo.png/840x560.webp",
        );
        expect(upload_path("/user_uploads/download/2/ab/xyz/photo.png")).toBe(
            "/user_uploads/download/2/ab/xyz/photo.png",
        );
    });

    it("ignores other URLs", () => {
        expect(upload_path("https://example.com/user_uploads/2/ab/photo.png")).toBeUndefined();
        expect(upload_path("/user_uploads/temporary/abc/photo.png")).toBeUndefined();
        expect(upload_path("/static/images/logo.svg")).toBeUndefined();
        expect(upload_path("http://[")).toBeUndefined();
    });
});

describe("postprocess_content", () => {
    it("removes scripts and event handler attributes", () => {
        const {root} = process('<p onclick="alert(1)">Hi<script>alert(2)</script></p>');
        expect(root.innerHTML).toBe("<p>Hi</p>");
    });

    it("opens external links in a new tab, and app links in place", () => {
        const {root} = process(
            '<p><a href="https://zulip.com">a</a> <a href="/#narrow/channel/9-Denmark" target="_blank">b</a> <a>c</a></p>',
        );
        const [external, internal, bare] = root.querySelectorAll("a");
        expect(external!.getAttribute("target")).toBe("_blank");
        expect(external!.getAttribute("rel")).toBe("noopener noreferrer");
        expect(external!.title).toBe("https://zulip.com/");
        expect(internal!.hasAttribute("target")).toBe(false);
        expect(bare!.hasAttribute("title")).toBe(false);
    });

    it("keeps a link's own title after its URL", () => {
        const {root} = process(
            '<p><a href="https://zulip.com" title="Zulip">a</a> <a href="https://zulip.com" title="https://zulip.com">b</a></p>',
        );
        const [titled, plain] = root.querySelectorAll("a");
        expect(titled!.title).toBe("https://zulip.com/\nZulip");
        expect(plain!.title).toBe("https://zulip.com/");
    });

    it("removes unsafe and invalid links", () => {
        const {root} = process(
            '<p><a href="javascript:alert(1)" title="x">a</a><a href="http://[">b</a></p>',
        );
        for (const link of root.querySelectorAll("a")) {
            expect(link.hasAttribute("href")).toBe(false);
            expect(link.hasAttribute("title")).toBe(false);
        }
    });

    it("titles links to uploaded files with the file name", () => {
        const {root} = process('<p><a href="/user_uploads/2/ab/xyz/my%20notes.pdf">notes</a></p>');
        expect(root.querySelector("a")!.title).toBe("Download my notes.pdf");
    });

    it("titles links to files whose name is not valid URL encoding", () => {
        const {root} = process('<p><a href="/user_uploads/2/ab/100%zz.txt">notes</a></p>');
        expect(root.querySelector("a")?.title).toBe("Download 100%zz.txt");
    });

    it("shows a larger preview of YouTube videos in older messages", () => {
        const {root} = process(
            '<div class="youtube-video message_inline_image"><a href="https://www.youtube.com/watch?v=abc"><img src="https://i.ytimg.com/vi/abc/default.jpg"></a></div>',
        );
        expect(root.querySelector("img")!.getAttribute("src")).toBe(
            "https://i.ytimg.com/vi/abc/mqdefault.jpg",
        );
    });

    it("prepares image previews of uploads", () => {
        const {root, upload_paths} = process(
            '<div class="message_inline_image"><a href="/user_uploads/2/ab/xyz/photo.png" title="photo.png"><img data-original-dimensions="1000x500" src="/user_uploads/thumbnail/2/ab/xyz/photo.png/840x560.webp"></a></div>',
        );
        const preview = root.querySelector(".message-media-preview-image")!;
        expect(preview.querySelector("a")!.classList.contains("media-anchor-element")).toBe(true);
        expect(preview.querySelector("a")!.getAttribute("aria-label")).toBe("photo.png");
        expect(preview.querySelector("a")!.dataset["tooltip"]).toBe("photo.png");
        expect(preview.querySelector("a")!.hasAttribute("title")).toBe(false);
        expect(preview.querySelector("img")!.getAttribute("alt")).toBe("");
        const img = preview.querySelector("img")!;
        expect(img.getAttribute("loading")).toBe("lazy");
        expect(img.getAttribute("width")).toBe("1000");
        expect(img.getAttribute("height")).toBe("500");
        expect(img.style.width).toBe("min(20em, 1000px)");
        expect(upload_paths).toEqual(["/user_uploads/thumbnail/2/ab/xyz/photo.png/840x560.webp"]);
    });

    // As the server renders ![name](/user_uploads/2/ab/name).
    function inline_image(name: string): string {
        return `<img alt="${name}" class="inline-image" data-original-dimensions="1280x800" data-original-src="/user_uploads/2/ab/${name}" src="/user_uploads/thumbnail/2/ab/${name}/840x560.webp">`;
    }

    it("links an image in the text to its original", () => {
        const {root, upload_paths} = process(`<p>See ${inline_image("cat.png")} here</p>`);
        const wrapper = root.querySelector(":scope > p > span.message-media-inline-image")!;
        expect(wrapper.className).toBe("message-media-inline-image");
        const link = wrapper.querySelector("a")!;
        expect(link.getAttribute("href")).toBe("/user_uploads/2/ab/cat.png");
        expect(link.target).toBe("_blank");
        expect(link.getAttribute("aria-label")).toBe("cat.png");
        expect(link.classList.contains("media-anchor-element")).toBe(true);
        expect(link.querySelector("img")!.style.width).toBe("min(16em, 1280px)");
        expect(upload_paths).toEqual(["/user_uploads/thumbnail/2/ab/cat.png/840x560.webp"]);

        const opening = process(`<p>${inline_image("cat.png")} here</p>`).root;
        expect(opening.querySelector(".message-media-opens-line")).not.toBeNull();
        expect(opening.querySelector(".message-thumbnail-gallery")).toBeNull();
        // One without its original stays as it is.
        const bare = '<p><img class="inline-image" alt="x"></p>';
        expect(process(bare).root.querySelector("a")).toBeNull();
    });

    it("puts images on their own lines in a gallery", () => {
        const {root} = process(
            `<p>Look:<br>\n${inline_image("a.png")}<br>\n${inline_image("b.png")}<br>\nNice?</p>`,
        );
        const galleries = root.querySelectorAll(":scope > p > span.message-thumbnail-gallery");
        expect(galleries).toHaveLength(1);
        expect(
            [...galleries[0]!.querySelectorAll(":scope > .message-media-gallery-image a")].map(
                (link) => link.getAttribute("aria-label"),
            ),
        ).toEqual(["a.png", "b.png"]);
        expect(root.querySelector("br")).toBeNull();
        expect(
            process(`<p>${inline_image("a.png")}</p>`).root.querySelector(
                ":scope .message-thumbnail-gallery .message-media-gallery-image",
            ),
        ).not.toBeNull();
    });

    it("puts previews of links that follow each other in a gallery", () => {
        const preview = (name: string): string =>
            `<div class="message_inline_image"><a href="/user_uploads/2/ab/${name}"><img src="/user_uploads/thumbnail/2/ab/${name}/840x560.webp"></a></div>`;
        const {root} = process(`<p>a</p>${preview("a.png")}${preview("b.png")}<p>b</p>`);
        const gallery = root.querySelector("div.message-thumbnail-gallery")!;
        expect(gallery.children).toHaveLength(2);
        expect(gallery.nextElementSibling?.textContent).toBe("b");
    });

    it("leaves external images and emoji alone", () => {
        const {root, upload_paths} = process(
            '<div class="message_inline_image"><a href="https://example.com/a.png"><img src="https://example.com/a.png" data-original-dimensions="0x0"></a></div><p><img class="emoji" src="/user_avatars/2/emoji/images/1.png"><img alt="no source"></p>',
        );
        expect(
            root
                .querySelector(".message-media-preview-image")!
                .querySelector("img")!
                .getAttribute("src"),
        ).toBe("https://example.com/a.png");
        expect(root.querySelector("img.emoji")!.hasAttribute("loading")).toBe(false);
        expect(upload_paths).toEqual([]);
    });

    it("shows the still thumbnail of an animated image", () => {
        const {root, upload_paths} = process(
            '<div class="message_inline_image"><a href="/user_uploads/2/ab/cat.gif"><img data-animated="true" src="/user_uploads/thumbnail/2/ab/cat.gif/840x560-anim.webp"></a></div><div class="message_inline_image"><a href="/user_uploads/2/ab/odd.gif"><img data-animated="true" src="/user_uploads/2/ab/odd.gif"></a></div>',
        );
        expect(upload_paths).toEqual([
            "/user_uploads/thumbnail/2/ab/cat.gif/840x560.webp",
            "/user_uploads/2/ab/odd.gif",
        ]);
        expect(root.querySelectorAll(".message-media-animated-still")).toHaveLength(1);
    });

    it("animates image previews as the user's setting says", () => {
        const html =
            '<div class="message_inline_image"><a href="/user_uploads/2/ab/cat.gif"><img data-animated="true" src="/user_uploads/thumbnail/2/ab/cat.gif/840x560-anim.webp"></a></div><div class="message_inline_image"><a href="/user_uploads/2/ab/dog.png"><img src="/user_uploads/thumbnail/2/ab/dog.png/840x560.webp"></a></div>';
        const previews = (
            animate: "always" | "on_hover" | "never",
            is_mobile = false,
        ): {
            paths: string[];
            animated_paths: (string | undefined)[];
            stills: number;
        } => {
            const {fragment, hover_animated_images} = postprocess_content(html, {
                ...context,
                image_previews: {
                    formats: {preferred: "300x200.jpg", animated: "300x200-anim.gif"},
                    animate,
                    is_mobile,
                    size_em: 10,
                },
            });
            return {
                paths: media_upload_paths(fragment),
                animated_paths: hover_animated_images.map(({animated_src}) => animated_src),
                stills: fragment.querySelectorAll(".message-media-animated-still").length,
            };
        };
        const still = "/user_uploads/thumbnail/2/ab/cat.gif/300x200.jpg";
        const animated = "/user_uploads/thumbnail/2/ab/cat.gif/300x200-anim.gif";
        const dog = "/user_uploads/thumbnail/2/ab/dog.png/300x200.jpg";
        expect(previews("always")).toEqual({
            paths: [animated, dog],
            animated_paths: [],
            stills: 0,
        });
        expect(previews("on_hover")).toEqual({
            paths: [still, dog],
            animated_paths: [animated],
            stills: 1,
        });
        // Without hovering, "on_hover" plays them.
        expect(previews("on_hover", true)).toEqual({
            paths: [animated, dog],
            animated_paths: [],
            stills: 0,
        });
        // Only the image viewer plays them.
        expect(previews("never")).toEqual({
            paths: [still, dog],
            animated_paths: [],
            stills: 1,
        });
    });

    it("keeps the server's thumbnails without its thumbnail formats", () => {
        const {upload_paths} = process(
            '<div class="message_inline_image"><a href="/user_uploads/2/ab/cat.gif"><img data-animated="true" src="/user_uploads/thumbnail/2/ab/cat.gif/840x560-anim.webp"></a></div>',
            {
                image_previews: {
                    formats: undefined,
                    animate: "on_hover",
                    is_mobile: false,
                    size_em: 10,
                },
            },
        );
        expect(upload_paths).toEqual(["/user_uploads/thumbnail/2/ab/cat.gif/840x560-anim.webp"]);
    });

    it("marks video previews, and prepares uploaded videos for blob URLs", () => {
        const {root, upload_paths} = process(
            '<div class="message_inline_image message_inline_video"><a href="https://example.com/a.mp4"><video src="https://example.com/a.mp4"></video></a></div><div class="message_inline_image message_inline_video"><a href="/user_uploads/2/ab/b.mp4"><video src="/user_uploads/2/ab/b.mp4" poster="/user_uploads/2/ab/b.png"></video></a></div>',
        );
        expect(root.querySelectorAll(".message-media-preview-video")).toHaveLength(2);
        expect(root.querySelector("video")!.getAttribute("src")).toBe("https://example.com/a.mp4");
        expect(upload_paths).toEqual(["/user_uploads/2/ab/b.mp4", "/user_uploads/2/ab/b.png"]);
    });

    it("gives audio files a player and a download button", () => {
        const {root, upload_paths} = process(
            '<p><audio controls preload="metadata" src="/user_uploads/2/ab/song.mp3" title="song.mp3"></audio> <audio src="https://example.com/a.ogg"></audio></p>',
        );
        const [uploaded, external] = root.querySelectorAll(".media-audio-wrapper");
        // Shown below the player, but not part of the message's text.
        expect(uploaded!.getAttribute("data-name")).toBe("song.mp3");
        expect(uploaded!.textContent).toBe("");
        expect(external!.hasAttribute("data-name")).toBe(false);
        const audio = uploaded!.querySelector("audio")!;
        expect(audio.classList.contains("media-audio-element")).toBe(true);
        expect(audio.hasAttribute("controls")).toBe(true);
        const download = uploaded!.querySelector("a.media-audio-download")!;
        expect(download.getAttribute("href")).toBe("/user_uploads/2/ab/song.mp3");
        expect(download.getAttribute("aria-label")).toBe("Download");
        expect(download.getAttribute("title")).toBe("Download song.mp3");
        expect(download.querySelector(".zulip-icon-download")).not.toBeNull();
        expect(external!.querySelector("audio")!.getAttribute("src")).toBe(
            "https://example.com/a.ogg",
        );
        expect(upload_paths).toEqual(["/user_uploads/2/ab/song.mp3"]);
    });

    it("gives audio without a file no download button", () => {
        const {root} = process("<p><audio></audio></p>");
        expect(root.querySelector(":scope .media-audio-wrapper audio")).not.toBeNull();
        expect(root.querySelector(".media-audio-download")).toBeNull();
    });

    it("highlights mentions of the current user and shows current names", () => {
        const {root} = process(
            '<p><span class="user-mention" data-user-id="11">@Iago</span> <span class="user-mention" data-user-id="8">@Hamlet</span> <span class="user-mention silent" data-user-id="8">Hamlet</span> <span class="user-mention" data-user-id="99">@Gone</span> <span class="user-mention" data-user-email="old@zulip.com">@Old</span></p>',
        );
        const mentions = [...root.querySelectorAll(".user-mention")];
        expect(mentions.map((mention) => mention.textContent)).toEqual([
            "@Iago",
            "@King Hamlet",
            "King Hamlet",
            "@Gone",
            "@Old",
        ]);
        expect(mentions.map((mention) => mention.classList.contains("user-mention-me"))).toEqual([
            true,
            false,
            false,
            false,
            false,
        ]);
    });

    it("highlights silent mentions of the current user too", () => {
        const {root} = process(
            '<p><span class="user-mention silent" data-user-id="11">Iago</span></p>',
        );
        expect(root.querySelector(".user-mention-me")!.textContent).toBe("Iago");
    });

    it("leaves mentions without a valid user or group alone", () => {
        const {root} = process(
            '<p><span class="user-mention">@nobody</span> <span class="user-group-mention" data-user-group-id="not-a-number">@bogus</span></p>',
        );
        expect(root.textContent).toBe("@nobody @bogus");
        expect(root.querySelector(".user-mention-me")).toBeNull();
    });

    it("finds the user of an old message's mention by email", () => {
        const {root} = process(
            '<p><span class="user-mention" data-user-email="hamlet@zulip.com">@Hamlet</span> <span class="user-mention" data-user-email="*">@all</span> <span class="user-mention" data-user-email="gone@zulip.com">@Gone</span></p>',
            {
                is_stream_wildcard_mentioned: true,
                user_id_of_email: (email) => (email === "hamlet@zulip.com" ? 8 : undefined),
            },
        );
        expect(root.textContent).toBe("@King Hamlet @all @Gone");
        const mentions = [...root.querySelectorAll<HTMLElement>(".user-mention")];
        expect(mentions.map((mention) => mention.dataset["userId"])).toEqual(["8", "*", undefined]);
        expect(mentions[1]!.classList).toContain("user-mention-me");
    });

    it("ends a bot's mention in a bot icon", () => {
        const {root} = process(
            '<p><span class="user-mention" data-user-id="8">@Hamlet</span> <span class="user-mention silent" data-user-id="8">Hamlet</span> <span class="user-mention" data-user-id="11">@Iago</span></p>',
            {
                user_full_name: (user_id) => (user_id === 8 ? "Welcome Bot" : "Iago"),
                is_bot: (user_id) => user_id === 8,
            },
        );
        const mentions = [...root.querySelectorAll(".user-mention")];
        expect(mentions.map((mention) => mention.textContent)).toEqual([
            "@Welcome Bot",
            "Welcome Bot",
            "@Iago",
        ]);
        expect(
            mentions.map((mention) =>
                mention.querySelector(".zulip-icon-bot")?.getAttribute("aria-label"),
            ),
        ).toEqual(["Bot", "Bot", undefined]);
    });

    it("highlights each wildcard mention only with its own flag", () => {
        const html =
            '<p><span class="user-mention" data-user-id="*">@all</span> <span class="topic-mention">@topic</span></p>';
        const highlighted = (fields: Partial<PostprocessContext>): (string | null)[] =>
            [...process(html, fields).root.querySelectorAll(".user-mention-me")].map(
                (mention) => mention.textContent,
            );
        expect(highlighted({})).toEqual([]);
        expect(highlighted({is_stream_wildcard_mentioned: true})).toEqual(["@all"]);
        expect(highlighted({is_topic_wildcard_mentioned: true})).toEqual(["@topic"]);
    });

    it("highlights mentions of the user's groups and shows current group names", () => {
        const {root} = process(
            '<p><span class="user-group-mention" data-user-group-id="3">@old name</span> <span class="user-group-mention silent" data-user-group-id="4">role:members</span> <span class="user-group-mention" data-user-group-id="99">@gone</span> <span class="user-group-mention">@legacy</span></p>',
        );
        const mentions = [...root.querySelectorAll(".user-group-mention")];
        expect(mentions.map((mention) => mention.textContent)).toEqual([
            "@support",
            "Everyone except guests",
            "@gone",
            "@legacy",
        ]);
        expect(mentions.map((mention) => mention.classList.contains("user-mention-me"))).toEqual([
            true,
            false,
            false,
            false,
        ]);
    });

    it("keeps the words that a search highlighted in names", () => {
        const {root} = process(
            '<p><span class="user-mention" data-user-id="8">@Old <span class="highlight">Hamlet</span></span> <span class="user-group-mention" data-user-group-id="3">@<span class="highlight">helpers</span></span> <a class="stream" data-stream-id="9" href="/#narrow/channel/9-old">#<span class="highlight">old</span></a> <a class="stream-topic" data-stream-id="9" href="/#narrow/channel/9-old/topic/lunch">#old &gt; <span class="highlight">lunch</span></a></p>',
        );
        expect(root.textContent).toBe("@Old Hamlet @helpers #old #old > lunch");
        expect(root.querySelectorAll(".highlight")).toHaveLength(4);
        expect(root.querySelector(".user-group-mention")!.classList).toContain("user-mention-me");
        expect(
            root
                .querySelector<HTMLElement>("a.stream")!
                .style.getPropertyValue("--color-channel-link"),
        ).toBe("#76ce90");
    });

    it("colors channel links with their channel's color", () => {
        const {root} = process(
            '<p><a class="stream" data-stream-id="9" href="/#narrow/channel/9-Denmark">#Denmark</a><a class="stream" data-stream-id="99" href="/#narrow/channel/99-gone">#gone</a></p>',
        );
        const [known, unknown] = root.querySelectorAll<HTMLElement>("a.stream");
        expect(known!.style.getPropertyValue("--color-channel-link")).toBe("#76ce90");
        expect(unknown!.style.getPropertyValue("--color-channel-link")).toBe("");
    });

    it("shows channel, topic and message links with the channel's current name", () => {
        const {root} = process(
            '<p><a class="stream" data-stream-id="9" href="/#narrow/channel/9-old">#old</a> <a class="stream-topic" data-stream-id="9" href="/#narrow/channel/9-old/topic/a.2Fb.2Ec.25">#old &gt; a/b.c%</a> <a class="stream-topic" data-stream-id="9" href="/#narrow/channel/9-old/topic/">#old &gt; <em>general chat</em></a> <a class="message-link" href="/#narrow/channel/9-old/topic/lunch/near/12">#old &gt; lunch @ 💬</a> <a class="message-link" href="/#narrow/channel/9-old/topic/bad.Z/near/12">#old &gt; bad @ 💬</a> <a class="stream-topic" data-stream-id="9" href="/#narrow/channel/9-old">#old</a> <a class="stream-topic" data-stream-id="99" href="/#narrow/channel/99-gone/topic/x">#gone &gt; x</a></p>',
        );
        const links = [...root.querySelectorAll<HTMLElement>("a")];
        expect(links.map((link) => link.textContent)).toEqual([
            "#Denmark",
            "#Denmark > a/b.c%",
            "#Denmark > general chat",
            "#Denmark > lunch @ 💬",
            "#old > bad @ 💬",
            "#old",
            "#gone > x",
        ]);
        expect(links[2]!.querySelector(".empty-topic-display")!.textContent).toBe("general chat");
        expect(links[3]!.style.getPropertyValue("--color-channel-link")).toBe("#76ce90");
    });

    it("shows topic links that were written as Markdown links like others", () => {
        const {root} = process(
            '<p><a href="/#narrow/channel/9-old/topic/lunch.20.2A/with/12">#old &gt; lunch *</a> <a href="/#narrow/channel/9-old/topic//with/12">#old &gt; general chat</a> <a href="/#narrow/channel/9-old/topic/lunch/with/12">the plan</a> <a href="https://example.com/#narrow/channel/9-old/topic/lunch">#old &gt; lunch</a></p>',
        );
        const links = [...root.querySelectorAll("a")];
        expect(links.map((link) => link.textContent)).toEqual([
            "#Denmark > lunch *",
            "#Denmark > general chat",
            "the plan",
            "#old > lunch",
        ]);
        expect(links.map((link) => link.classList.contains("stream-topic"))).toEqual([
            true,
            true,
            false,
            false,
        ]);
    });

    it("shows the icon of a channel in links to it", () => {
        const icon_class = (fields: Partial<LinkedChannel>): string | null | undefined => {
            const {root} = process(
                '<p><a class="stream" data-stream-id="9" href="/#narrow/channel/9-old">#old</a> <a class="stream-topic" data-stream-id="9" href="/#narrow/channel/9-old/topic/lunch">#old &gt; lunch</a></p>',
                {channel: () => ({...denmark, ...fields})},
            );
            const links = [...root.querySelectorAll("a")];
            expect(links.map((link) => link.textContent)).toEqual(["#Denmark", "#Denmark > lunch"]);
            const classes = links.map((link) => link.querySelector("svg")?.getAttribute("class"));
            expect(classes[1]).toBe(classes[0]);
            return classes[0];
        };
        expect(icon_class({})).toContain("zulip-icon-hashtag");
        expect(icon_class({invite_only: true})).toContain("zulip-icon-lock");
        expect(icon_class({is_web_public: true})).toContain("zulip-icon-globe");
        expect(icon_class({invite_only: true, is_archived: true})).toContain("zulip-icon-archive");
    });

    it("highlights alert words in text and in a topic link's topic", () => {
        const {root} = process(
            '<p>Lunch: <a class="stream-topic" data-stream-id="9" href="/#narrow/channel/9-old/topic/lunch.20.3Ctoday.3E">#old &gt; lunch &lt;today&gt;</a> <a class="stream" data-stream-id="9" href="/#narrow/channel/9-old">#old</a></p>',
            {alert_words: ["lunch", "denmark"]},
        );
        expect([...root.querySelectorAll(".alert-word")].map((word) => word.textContent)).toEqual([
            "Lunch",
            "lunch",
        ]);
        const topic_link = root.querySelector("a.stream-topic")!;
        // Its arrow follows the names, not the language of the page.
        expect(topic_link.getAttribute("dir")).toBe("auto");
        expect(topic_link.textContent).toBe("#Denmark > lunch <today>");
        expect(topic_link.querySelector(".alert-word")!.textContent).toBe("lunch");
    });

    it("highlights alert words in a message link's topic", () => {
        const {root} = process(
            '<p><a class="message-link" href="/#narrow/channel/9-old/topic/alert/near/123">#old &gt; alert @ 💬</a></p>',
            {alert_words: ["alert"]},
        );
        const link = root.querySelector("a.message-link")!;
        expect(link.textContent).toBe("#Denmark > alert @ 💬");
        expect(link.querySelector(".alert-word")!.textContent).toBe("alert");
    });

    it("shows timestamps in local time", () => {
        const {root} = process(
            '<p><time datetime="2017-06-05T22:30:00Z">2017-06-05T22:30</time><time datetime="soon">soon</time><time>bare</time></p>',
        );
        const [valid, invalid, bare] = root.querySelectorAll("time");
        expect(valid!.textContent).toBe(
            format_markdown_time(new Date("2017-06-05T22:30:00Z"), false),
        );
        expect(valid!.querySelector(".timestamp-content-wrapper")).not.toBeNull();
        expect(invalid!.textContent).toBe("soon");
        expect(bare!.textContent).toBe("bare");
    });

    it("explains timestamps' time zone in their tooltip", () => {
        const time = new Date("2017-06-05T22:30:00Z");
        const {root} = process(`<p><time datetime="${time.toISOString()}">x</time></p>`);
        const element = root.querySelector("time")!;
        expect(element.dataset["tooltip"]).toBe("Everyone sees this in their own time zone.");
        expect(element.dataset["tooltipNote"]).toBe(
            `Your time zone: ${time_zone_with_utc_offset(time)}`,
        );
        expect(element.querySelector(".zulip-icon-clock")).not.toBeNull();
    });

    it("keeps an old message's note about an unreadable time", () => {
        const {root} = process(
            '<p><span class="timestamp-error">Invalid time format: soon</span></p>',
        );
        expect(root.textContent).toBe("Invalid time format: soon");
    });

    it("shows timestamps in 24-hour time when the user prefers it", () => {
        const time = new Date(2017, 5, 5, 13, 5);
        expect(format_markdown_time(time, false)).toBe("Mon, Jun 5, 2017, 1:05 PM");
        expect(format_markdown_time(time, true)).toBe("Mon, Jun 5, 2017, 13:05");
        const {root} = process(`<p><time datetime="${time.toISOString()}">x</time></p>`, {
            twenty_four_hour_time: true,
        });
        expect(root.textContent).toBe("Mon, Jun 5, 2017, 13:05");
    });

    it("shows Unicode emoji as images from the user's emoji set", () => {
        const html =
            '<p><span aria-label="smile" class="emoji emoji-1f604" role="img" title="smile">:smile:</span><span class="emoji emoji-zulip">:zulip:</span><span class="emoji">:x:</span><span class="emoji emoji-../x">:bad:</span></p>';
        const emoji = (emojiset: string): string[][] =>
            [...process(html, {emojiset}).root.querySelectorAll(".emoji")].map((element) =>
                element instanceof HTMLImageElement
                    ? [element.className, element.getAttribute("src")!, element.alt]
                    : [element.className, element.textContent],
            );
        expect(emoji("google")).toEqual([
            ["emoji emoji-1f604", "/static/generated/emoji/images-google-64/1f604.png", ":smile:"],
            ["emoji emoji-zulip", "/static/generated/emoji/images-google-64/zulip.png", ":zulip:"],
            ["emoji", ":x:"],
            ["emoji emoji-../x", ":bad:"],
        ]);
        expect(emoji("twitter")[0]![1]).toBe("/static/generated/emoji/images-twitter-64/1f604.png");
    });

    it("enlarges emoji in their tooltip, in place of the browser's own", () => {
        const {root} = process(
            '<p><span class="emoji emoji-1f604" title="smile">:smile:</span><img alt=":green_tick:" class="emoji" src="/user_avatars/2/emoji/images/1.png" title="green tick"></p>',
        );
        const images = [...root.querySelectorAll<HTMLImageElement>("img.emoji")];
        expect(images.map((image) => image.dataset["tooltip"])).toEqual([
            ":smile:",
            ":green_tick:",
        ]);
        for (const image of images) {
            expect(image.dataset["tooltipEmoji"]).toBe("");
            expect(image.title).toBe("");
        }
    });

    it("leaves room for the longest number of a numbered list", () => {
        const number_length = (html: string): string =>
            process(html).root.querySelector("ol")!.style.getPropertyValue("--list-number-length");
        expect(number_length("<ol><li>a</li><li>b</li></ol>")).toBe("1");
        expect(number_length('<ol start="98"><li>a</li><li>b</li></ol>')).toBe("2");
        expect(number_length('<ol start="99"><li>a</li><li>b</li></ol>')).toBe("3");
    });

    it("marks messages of nothing but emoji, to show them larger", () => {
        const smile = '<span class="emoji emoji-1f604" title="smile">:smile:</span>';
        const custom = '<img class="emoji" src="/user_avatars/2/emoji/images/1.png">';
        const is_emoji_only = (html: string, emojiset = "google"): boolean =>
            process(html, {emojiset}).root.querySelector(".emoji-only") !== null;
        expect(is_emoji_only(`<p>${smile} ${custom}</p>`)).toBe(true);
        expect(is_emoji_only(`<p>${smile} hi</p>`)).toBe(false);
        expect(is_emoji_only(`<p>${smile}<strong>hi</strong></p>`)).toBe(false);
        expect(is_emoji_only(`<p>${smile}</p><p>${smile}</p>`)).toBe(false);
        expect(is_emoji_only(`<h1>${smile}</h1>`)).toBe(false);
        expect(is_emoji_only("<p></p>")).toBe(false);
        expect(is_emoji_only(`<p>${smile}</p>`, "text")).toBe(false);
    });

    it("shows every emoji as its name with the text emoji set", () => {
        const {root} = process(
            '<p>Hi <span aria-label="smile" class="emoji emoji-1f604" role="img" title="smile">:smile:</span> <img alt=":green_tick:" class="emoji" src="/user_avatars/2/emoji/images/1.png" title="green tick"></p>',
            {emojiset: "text"},
        );
        expect(root.textContent).toBe("Hi :smile: :green tick:");
        expect(root.querySelector(".emoji")).toBeNull();
    });

    it("makes spoiler headers buttons, and adds a header to those without one", () => {
        const {root} = process(
            '<div class="spoiler-block"><div class="spoiler-header">\n<p>header <a href="https://zulip.com">link</a></p>\n</div><div class="spoiler-content" aria-hidden="true">\n<p>content</p>\n</div></div><div class="spoiler-block"><div class="spoiler-header">\n</div><div class="spoiler-content" aria-hidden="true"></div></div>',
        );
        const headers = root.querySelectorAll(".spoiler-header");
        expect([...headers].map((header) => header.textContent.trim())).toEqual([
            "header link",
            "Spoiler",
        ]);
        expect(headers[0]!.getAttribute("role")).toBe("button");
        expect(headers[0]!.getAttribute("tabindex")).toBe("0");
        expect(headers[0]!.querySelector("p")!.classList.contains("spoiler-header-text")).toBe(
            true,
        );

        const content = root.querySelector(".spoiler-content")!;
        expect(headers[0]!.getAttribute("aria-expanded")).toBe("false");
        expect(toggle_spoiler(headers[0]!.querySelector("p")!)).toBe(true);
        expect(content.classList.contains("spoiler-content-open")).toBe(true);
        expect(content.getAttribute("aria-hidden")).toBe("false");
        expect(headers[0]!.getAttribute("aria-expanded")).toBe("true");
        expect(toggle_spoiler(headers[0]!.querySelector(".spoiler-arrow")!)).toBe(true);
        expect(content.classList.contains("spoiler-content-open")).toBe(false);
        expect(toggle_spoiler(content)).toBe(false);
        // A link in the header is followed, not a toggle.
        expect(toggle_spoiler(headers[0]!.querySelector("a")!)).toBe(false);
    });
});

describe("time_zone_with_utc_offset", () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    function with_names(short: string, long_offset: string): string {
        vi.spyOn(Intl.DateTimeFormat.prototype, "formatToParts").mockImplementation(function (
            this: Intl.DateTimeFormat,
        ) {
            const value = this.resolvedOptions().timeZoneName === "short" ? short : long_offset;
            return [{type: "timeZoneName", value}];
        });
        return time_zone_with_utc_offset(new Date(0));
    }

    it("names the zone and its offset from UTC", () => {
        expect(with_names("IST", "GMT+05:30")).toBe("IST (UTC+05:30)");
        expect(with_names("GMT+5:30", "GMT+05:30")).toBe("(UTC+05:30)");
        expect(with_names("", "GMT-03:00")).toBe("(UTC-03:00)");
        expect(with_names("UTC", "GMT")).toBe("UTC");
        expect(with_names("GMT", "GMT")).toBe("UTC");
    });
});
