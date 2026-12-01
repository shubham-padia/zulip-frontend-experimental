// The emoji of users' statuses.

import type {EmojiDict} from "../emoji/emoji_data.ts";
import {zulip_emoji} from "../emoji/emoji_data.ts";
import type {AppState} from "../state/types.ts";

// The emoji of a user's status, which the web app shows after the
// name.
export function get_status_emoji(
    state: Pick<AppState, "user_status_emoji" | "realm_emoji">,
    user_id: number,
): EmojiDict | undefined {
    const status = state.user_status_emoji[user_id];
    if (status === undefined) {
        return undefined;
    }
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
