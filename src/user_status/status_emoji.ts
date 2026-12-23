// The emoji of users' statuses.

import type {EmojiDict} from "../emoji/emoji_data.ts";
import {zulip_emoji} from "../emoji/emoji_data.ts";
import type {AppState, StatusEmoji} from "../state/types.ts";

// A status emoji as the emoji glyph shows it. A custom emoji the
// organization no longer has shows nothing.
export function status_emoji_dict(
    state: Pick<AppState, "realm_emoji">,
    status: StatusEmoji,
): EmojiDict | undefined {
    switch (status.reaction_type) {
        case "unicode_emoji":
            return {
                is_realm_emoji: false,
                name: status.emoji_name,
                aliases: [status.emoji_name],
                emoji_code: status.emoji_code,
            };
        case "zulip_extra_emoji":
            return zulip_emoji;
        case "realm_emoji": {
            const emoji = state.realm_emoji[status.emoji_code];
            return emoji === undefined
                ? undefined
                : {
                      is_realm_emoji: true,
                      name: emoji.name,
                      aliases: [emoji.name],
                      emoji_code: emoji.id,
                      reaction_type: "realm_emoji",
                      url: emoji.source_url,
                      still_url: emoji.still_url,
                  };
        }
    }
    return undefined;
}

// The emoji of a user's status, which the web app shows after the
// name.
export function get_status_emoji(
    state: Pick<AppState, "user_status_emoji" | "realm_emoji">,
    user_id: number,
): EmojiDict | undefined {
    const status = state.user_status_emoji[user_id];
    return status === undefined ? undefined : status_emoji_dict(state, status);
}

// Whether a user has a status: a text, an emoji or both.
export function has_user_status(
    state: Pick<AppState, "user_status_emoji" | "user_status_texts" | "realm_emoji">,
    user_id: number,
): boolean {
    return (
        state.user_status_texts[user_id] !== undefined ||
        get_status_emoji(state, user_id) !== undefined
    );
}
