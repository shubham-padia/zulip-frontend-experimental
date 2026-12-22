import {flush} from "solid-js";
import {afterEach, expect, it} from "vitest";

import type {EmojiDict} from "../../src/emoji/emoji_data.ts";
import {zulip_emoji} from "../../src/emoji/emoji_data.ts";
import {EmojiGlyph} from "../../src/emoji/emoji_glyph.tsx";
import {render_with_app} from "../fixtures/render_with_app.tsx";

afterEach(() => {
    document.body.replaceChildren();
});

const octopus: EmojiDict = {
    is_realm_emoji: false,
    name: "octopus",
    aliases: ["octopus"],
    emoji_code: "1f419",
};

it("shows emoji as images in the user's emoji set, live", () => {
    const app = render_with_app(() => (
        <>
            <EmojiGlyph emoji={octopus} />
            <EmojiGlyph emoji={zulip_emoji} />
        </>
    ));
    const sources = (): (string | null)[] =>
        [...app.container.querySelectorAll("img")].map((img) => img.getAttribute("src"));
    expect(sources()).toEqual([
        "/static/generated/emoji/images-google-64/1f419.png",
        "/static/generated/emoji/images/emoji/unicode/zulip.png",
    ]);
    app.update((state) => {
        state.user_settings.emojiset = "twitter";
    });
    expect(sources()[0]).toBe("/static/generated/emoji/images-twitter-64/1f419.png");
    // The "text" emoji set shows Google's images, as in Zulip's
    // emoji picker and typeahead.
    app.update((state) => {
        state.user_settings.emojiset = "text";
    });
    expect(sources()[0]).toBe("/static/generated/emoji/images-google-64/1f419.png");
    app.dispose();
});

it("shows the emoji's name when its image fails, until the image changes", () => {
    const app = render_with_app(() => <EmojiGlyph emoji={octopus} />);
    app.container.querySelector("img")!.dispatchEvent(new Event("error"));
    flush();
    expect(app.container.querySelector("img")).toBeNull();
    expect(app.container.textContent).toBe(":octopus:");
    app.update((state) => {
        state.user_settings.emojiset = "twitter";
    });
    expect(app.container.querySelector("img")?.getAttribute("src")).toBe(
        "/static/generated/emoji/images-twitter-64/1f419.png",
    );
    app.dispose();
});

it("shows a custom emoji as a still image where asked to", () => {
    const parrot: EmojiDict = {
        is_realm_emoji: true,
        name: "parrot",
        aliases: ["parrot"],
        emoji_code: "7",
        reaction_type: "realm_emoji",
        url: "/parrot.gif",
        still_url: "/parrot-still.png",
    };
    const app = render_with_app(() => (
        <>
            <EmojiGlyph emoji={parrot} />
            <EmojiGlyph emoji={parrot} still />
            {/* An emoji that is not animated has no still image. */}
            <EmojiGlyph emoji={{...parrot, still_url: null}} still />
        </>
    ));
    expect(
        [...app.container.querySelectorAll("img")].map((img) => img.getAttribute("src")),
    ).toEqual(["/parrot.gif", "/parrot-still.png", "/parrot.gif"]);
    app.dispose();
});
