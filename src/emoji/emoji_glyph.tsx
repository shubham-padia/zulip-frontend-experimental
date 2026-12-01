import type {JSX} from "@solidjs/web";
import {Match, Switch} from "solid-js";

import {emoji_code_to_text} from "../rendered_markdown/emoji.ts";
import {use_app} from "../state/app_context.ts";

import type {EmojiDict} from "./emoji_data.ts";
import "./emoji_glyph.css";

// An emoji as the user's emoji set shows it: custom emoji as their
// image, Unicode emoji with the system's emoji font, or by name with
// the "text" emoji set, as zulip-flutter does. Decorative: the
// control that holds it carries the emoji's name.
export function EmojiGlyph(props: {emoji: EmojiDict; class?: string}): JSX.Element {
    const {state} = use_app();
    const unicode = (): string | undefined =>
        props.emoji.is_realm_emoji ? undefined : emoji_code_to_text(props.emoji.emoji_code);
    return (
        <Switch
            fallback={
                <span class={["emoji-glyph", "emoji-glyph-text", props.class]} aria-hidden="true">
                    :{props.emoji.name}:
                </span>
            }
        >
            <Match when={props.emoji.is_realm_emoji ? props.emoji.url : undefined}>
                {(url) => (
                    <img
                        class={["emoji-glyph", "emoji-glyph-image", props.class]}
                        src={url()}
                        alt=""
                        loading="lazy"
                    />
                )}
            </Match>
            <Match when={state.user_settings.emojiset === "text" ? undefined : unicode()}>
                {(text) => (
                    <span class={["emoji-glyph", props.class]} aria-hidden="true">
                        {text()}
                    </span>
                )}
            </Match>
        </Switch>
    );
}
