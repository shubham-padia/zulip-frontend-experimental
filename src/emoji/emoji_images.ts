// The images of Unicode emoji, in the user's emoji set. The Zulip
// server serves one image of each emoji per emoji set, under
// static/generated/emoji/, the files zulip/zulip's emoji sprite
// sheets are built from.

// The emoji sets with images. With the "text" emoji set, Zulip shows
// emoji by name in messages and reactions, and with Google's images
// in the emoji picker and typeahead, as web/src/emojisets.ts does.
export type ImageEmojiset = "google" | "twitter";

export function image_emojiset(emojiset: string): ImageEmojiset {
    return emojiset === "twitter" ? "twitter" : "google";
}

// The image of a Unicode emoji, by its code, such as "1f44d" or
// "1f468-200d-1f4bb", or Zulip's own "zulip" emoji; undefined for a
// code no image can have.
export function unicode_emoji_url(emoji_code: string, emojiset: ImageEmojiset): string | undefined {
    if (!/^(?:[\da-f]+(?:-[\da-f]+)*|zulip)$/.test(emoji_code)) {
        return undefined;
    }
    return `/static/generated/emoji/images-${emojiset}-64/${emoji_code}.png`;
}
