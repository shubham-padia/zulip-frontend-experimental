import type {JSX} from "@solidjs/web";
import {Show, createSignal} from "solid-js";

import {use_app} from "../state/app_context.ts";

import type {EmojiDict} from "./emoji_data.ts";
import {image_emojiset, unicode_emoji_url} from "./emoji_images.ts";
import "./emoji_glyph.css";

// An emoji as Zulip's emoji picker and typeahead show it: custom
// emoji as their image, and Unicode emoji as the image from the
// user's emoji set, or Google's with the "text" emoji set. An image
// that fails to load shows the emoji's name. Decorative: the control
// that holds it carries the emoji's name.
export function EmojiGlyph(props: {
    emoji: EmojiDict;
    class?: string;
    // Shows an animated emoji as a still image, as in a status, which
    // would otherwise distract from what is being read.
    still?: boolean;
}): JSX.Element {
    const {state} = use_app();
    const [failed_url, set_failed_url] = createSignal<string>();
    const url = (): string | undefined =>
        props.emoji.is_realm_emoji
            ? ((props.still === true ? props.emoji.still_url : undefined) ?? props.emoji.url)
            : unicode_emoji_url(
                  props.emoji.emoji_code,
                  image_emojiset(state.user_settings.emojiset),
              );
    return (
        <Show
            when={url() === failed_url() ? undefined : url()}
            fallback={
                <span class={["emoji-glyph", "emoji-glyph-text", props.class]} aria-hidden="true">
                    :{props.emoji.name}:
                </span>
            }
        >
            {(src) => (
                <img
                    class={["emoji-glyph", "emoji-glyph-image", props.class]}
                    src={src()}
                    alt=""
                    loading="lazy"
                    onError={() => set_failed_url(src())}
                />
            )}
        </Show>
    );
}
