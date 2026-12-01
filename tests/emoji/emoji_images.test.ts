import {expect, it} from "vitest";

import {image_emojiset, unicode_emoji_url} from "../../src/emoji/emoji_images.ts";

it("shows Google's images except with Twitter's emoji set", () => {
    expect(image_emojiset("google")).toBe("google");
    expect(image_emojiset("twitter")).toBe("twitter");
    expect(image_emojiset("text")).toBe("google");
    // An emoji set the server dropped, such as "google-blob".
    expect(image_emojiset("google-blob")).toBe("google");
});

it("finds the server's image of a Unicode emoji", () => {
    expect(unicode_emoji_url("1f468-200d-1f4bb", "twitter")).toBe(
        "/static/generated/emoji/images-twitter-64/1f468-200d-1f4bb.png",
    );
    expect(unicode_emoji_url("zulip", "google")).toBe(
        "/static/generated/emoji/images-google-64/zulip.png",
    );
    expect(unicode_emoji_url("../secret", "google")).toBeUndefined();
    expect(unicode_emoji_url("", "google")).toBeUndefined();
    expect(unicode_emoji_url("1F44D", "google")).toBeUndefined();
});
