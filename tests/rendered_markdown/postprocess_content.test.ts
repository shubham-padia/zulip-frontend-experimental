import {describe, expect, it} from "vitest";

import {emoji_code_to_text} from "../../src/rendered_markdown/emoji.ts";
import {
    format_markdown_time,
    postprocess_content,
    toggle_spoiler,
    upload_path,
} from "../../src/rendered_markdown/postprocess_content.ts";
import type {PostprocessContext} from "../../src/rendered_markdown/postprocess_content.ts";

const context: PostprocessContext = {
    current_user_id: 11,
    is_mentioned: false,
    user_full_name: (user_id) => new Map([[8, "King Hamlet"]]).get(user_id),
    channel_color: (channel_id) => (channel_id === 9 ? "#76ce90" : undefined),
};

function process(
    html: string,
    fields: Partial<PostprocessContext> = {},
): {root: HTMLElement; upload_paths: string[]} {
    const {fragment, upload_images} = postprocess_content(html, {...context, ...fields});
    const root = document.createElement("div");
    root.append(fragment);
    return {root, upload_paths: upload_images.map(({path}) => path)};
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
    it("finds the original file of an upload URL", () => {
        expect(upload_path("/user_uploads/2/ab/xyz/photo.png")).toBe(
            "/user_uploads/2/ab/xyz/photo.png",
        );
        expect(upload_path(`${window.location.origin}/user_uploads/2/ab/xyz/a.pdf`)).toBe(
            "/user_uploads/2/ab/xyz/a.pdf",
        );
        expect(upload_path("/user_uploads/thumbnail/2/ab/xyz/photo.png/840x560.webp")).toBe(
            "/user_uploads/2/ab/xyz/photo.png",
        );
        expect(upload_path("/user_uploads/download/2/ab/xyz/photo.png")).toBe(
            "/user_uploads/2/ab/xyz/photo.png",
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

    it("prepares image previews of uploads for temporary URLs", () => {
        const {root, upload_paths} = process(
            '<div class="message_inline_image"><a href="/user_uploads/2/ab/xyz/photo.png" title="photo.png"><img data-original-dimensions="1000x500" src="/user_uploads/thumbnail/2/ab/xyz/photo.png/840x560.webp"></a></div>',
        );
        const preview = root.querySelector(".message-media-preview-image")!;
        expect(preview.querySelector("a")!.classList.contains("media-anchor-element")).toBe(true);
        const img = preview.querySelector("img")!;
        expect(img.hasAttribute("src")).toBe(false);
        expect(img.getAttribute("loading")).toBe("lazy");
        expect(img.getAttribute("width")).toBe("1000");
        expect(img.getAttribute("height")).toBe("500");
        expect(img.style.width).toBe("20em");
        expect(upload_paths).toEqual(["/user_uploads/2/ab/xyz/photo.png"]);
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

    it("marks video previews", () => {
        const {root} = process(
            '<div class="message_inline_image"><a href="https://example.com/a.mp4"><video src="https://example.com/a.mp4"></video></a></div>',
        );
        expect(root.querySelector(".message-media-preview-video")).not.toBeNull();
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

    it("highlights wildcard mentions only when the message mentions the user", () => {
        const html =
            '<p><span class="user-mention" data-user-id="*">@all</span> <span class="topic-mention">@topic</span></p>';
        expect(process(html).root.querySelectorAll(".user-mention-me")).toHaveLength(0);
        expect(
            process(html, {is_mentioned: true}).root.querySelectorAll(".user-mention-me"),
        ).toHaveLength(2);
    });

    it("colors channel links with their channel's color", () => {
        const {root} = process(
            '<p><a class="stream" data-stream-id="9" href="/#narrow/channel/9-Denmark">#Denmark</a><a class="stream" data-stream-id="99" href="/#narrow/channel/99-gone">#gone</a></p>',
        );
        const [known, unknown] = root.querySelectorAll<HTMLElement>("a.stream");
        expect(known!.style.getPropertyValue("--color-channel-link")).toBe("#76ce90");
        expect(unknown!.style.getPropertyValue("--color-channel-link")).toBe("");
    });

    it("shows timestamps in local time", () => {
        const {root} = process(
            '<p><time datetime="2017-06-05T22:30:00Z">2017-06-05T22:30</time><time datetime="soon">soon</time><time>bare</time></p>',
        );
        const [valid, invalid, bare] = root.querySelectorAll("time");
        expect(valid!.textContent).toBe(format_markdown_time(new Date("2017-06-05T22:30:00Z")));
        expect(valid!.querySelector(".timestamp-content-wrapper")).not.toBeNull();
        expect(invalid!.textContent).toBe("soon");
        expect(bare!.textContent).toBe("bare");
    });

    it("shows Unicode emoji as text", () => {
        const {root} = process(
            '<p><span aria-label="smile" class="emoji emoji-1f604" role="img" title="smile">:smile:</span><span class="emoji emoji-zulip">:zulip:</span><span class="emoji">:x:</span></p>',
        );
        expect([...root.querySelectorAll(".emoji")].map((emoji) => emoji.textContent)).toEqual([
            "😄",
            ":zulip:",
            ":x:",
        ]);
    });

    it("adds a toggle to spoilers, and a header to those without one", () => {
        const {root} = process(
            '<div class="spoiler-block"><div class="spoiler-header">\n<p>header</p>\n</div><div class="spoiler-content" aria-hidden="true">\n<p>content</p>\n</div></div><div class="spoiler-block"><div class="spoiler-header">\n</div><div class="spoiler-content" aria-hidden="true"></div></div>',
        );
        const headers = root.querySelectorAll(".spoiler-header");
        expect([...headers].map((header) => header.textContent.trim())).toEqual([
            "header",
            "Spoiler",
        ]);
        expect(headers[0]!.querySelector("p")!.classList.contains("spoiler-header-text")).toBe(
            true,
        );

        const content = root.querySelector(".spoiler-content")!;
        const button = headers[0]!.querySelector(".spoiler-button")!;
        expect(toggle_spoiler(headers[0]!.querySelector("p")!)).toBe(true);
        expect(content.classList.contains("spoiler-content-open")).toBe(true);
        expect(content.getAttribute("aria-hidden")).toBe("false");
        expect(button.getAttribute("aria-expanded")).toBe("true");
        expect(toggle_spoiler(button)).toBe(true);
        expect(content.classList.contains("spoiler-content-open")).toBe(false);
        expect(toggle_spoiler(content)).toBe(false);
    });
});
