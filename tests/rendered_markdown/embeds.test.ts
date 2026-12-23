// @vitest-environment jsdom

import {expect, it} from "vitest";

import {postprocess_content} from "../../src/rendered_markdown/postprocess_content.ts";
import type {PostprocessContext} from "../../src/rendered_markdown/postprocess_content.ts";

const context: PostprocessContext = {
    current_user_id: 11,
    is_stream_wildcard_mentioned: false,
    is_topic_wildcard_mentioned: false,
    user_full_name: () => undefined,
    show_guest_indicator: () => false,
    user_group: () => undefined,
    channel: () => undefined,
    channel_color: () => undefined,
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

function process(html: string): HTMLElement {
    const root = document.createElement("div");
    root.append(postprocess_content(html, context).fragment);
    return root;
}

it("gives link previews this client's class names", () => {
    const root = process(
        '<div class="message_embed"><a class="message_embed_image" href="https://example.com" style="background-image: url(&quot;/external_content/a/b&quot;)"></a><div class="data-container"><div class="message_embed_title"><a href="https://example.com" title="Example">Example</a></div><div class="message_embed_description">An example page</div></div></div>',
    );
    const embed = root.querySelector(".message-embed")!;
    expect(embed.querySelector(".message-embed-image")!.getAttribute("target")).toBe("_blank");
    expect(embed.querySelector(".message-embed-title")!.textContent).toBe("Example");
    expect(embed.querySelector(".message-embed-description")!.textContent).toBe("An example page");
    expect(root.querySelector(".message_embed, .message_embed_title")).toBeNull();
});

it("shows YouTube previews as image previews that link to the video", () => {
    const root = process(
        '<div class="youtube-video message_inline_image"><a data-id="dQw4w9WgXcQ" href="https://www.youtube.com/watch?v=dQw4w9WgXcQ"><img src="https://i.ytimg.com/vi/dQw4w9WgXcQ/mqdefault.jpg"></a></div>',
    );
    const preview = root.querySelector(".youtube-video")!;
    expect(preview.classList.contains("message-media-preview-image")).toBe(true);
    expect(preview.querySelector("a")!.classList.contains("media-anchor-element")).toBe(true);
    expect(preview.querySelector("a")!.getAttribute("aria-label")).toBe(
        "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
    );
    expect(preview.querySelector("img")!.getAttribute("src")).toBe(
        "https://i.ytimg.com/vi/dQw4w9WgXcQ/mqdefault.jpg",
    );
});

it("names the site of a link preview", () => {
    const root = process(
        '<div class="message_embed"><div class="data-container"><div class="message_embed_title"><a href="https://www.example.com/a">Example</a></div></div></div>',
    );
    const container = root.querySelector<HTMLElement>(".data-container")!;
    expect(container.dataset["site"]).toBe("example.com");
    // It is no text that copying would include.
    expect(container.textContent).toBe("Example");
});
