// A user's status emoji, after their name, as zulip/zulip's
// status_emoji.hbs (Apache-2.0). Its tooltip enlarges and names the
// emoji.

import "./user_status_emoji.css";

import type {JSX} from "@solidjs/web";
import {Show, createMemo} from "solid-js";

import {EmojiGlyph} from "../emoji/emoji_glyph.tsx";
import {use_app} from "../state/app_context.ts";

import {get_status_emoji} from "./status_emoji.ts";

export function UserStatusEmoji(props: {user_id: number; class?: string}): JSX.Element {
    const {state} = use_app();
    const emoji = createMemo(() => get_status_emoji(state, props.user_id));
    return (
        <Show when={emoji()}>
            {(current) => (
                <span
                    class={["user-status-emoji", props.class]}
                    data-tooltip={`:${current().name}:`}
                    data-tooltip-emoji=""
                >
                    <EmojiGlyph emoji={current()} still />
                </span>
            )}
        </Show>
    );
}
