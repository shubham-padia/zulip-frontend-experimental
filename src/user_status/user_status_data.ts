// What the "Set status" dialog offers and sends, as zulip/zulip's
// web/src/user_status_ui.ts (Apache-2.0).

import type {UserStatusUpdate} from "../api/users.ts";
import type {EmojiData} from "../emoji/emoji_data.ts";
import {emoji_reaction_details} from "../emoji/emoji_data.ts";
import {$t} from "../i18n.ts";
import type {StatusEmoji} from "../state/types.ts";

// The server's limit, in Unicode code points.
export const STATUS_TEXT_MAX_LENGTH = 60;

export type StatusSuggestion = {status_text: string; emoji: StatusEmoji | undefined};

// Zulip's suggested statuses, with their emoji. An emoji the server's
// emoji data does not have yet is left out.
export function default_status_suggestions(emoji_data: EmojiData | undefined): StatusSuggestion[] {
    const suggestion = (status_text: string, emoji_name: string): StatusSuggestion => {
        const emoji = emoji_data?.emojis_by_name.get(emoji_name);
        return {
            status_text,
            emoji: emoji === undefined ? undefined : emoji_reaction_details(emoji),
        };
    };
    return [
        suggestion($t({defaultMessage: "Busy"}), "working_on_it"),
        suggestion($t({defaultMessage: "In a meeting"}), "calendar"),
        suggestion($t({defaultMessage: "Commuting"}), "bus"),
        suggestion($t({defaultMessage: "Out sick"}), "hurt"),
        suggestion($t({defaultMessage: "Vacationing"}), "palm_tree"),
        suggestion($t({defaultMessage: "Working remotely"}), "house"),
        suggestion($t({defaultMessage: "At the office"}), "office"),
    ];
}

function same_emoji(a: StatusEmoji | undefined, b: StatusEmoji | undefined): boolean {
    return (
        a?.emoji_name === b?.emoji_name &&
        a?.emoji_code === b?.emoji_code &&
        a?.reaction_type === b?.reaction_type
    );
}

// As the web app, Save does something only when the trimmed text or
// the emoji changed.
export function status_changed(
    old_status: {status_text: string | undefined; emoji: StatusEmoji | undefined},
    new_status: {status_text: string; emoji: StatusEmoji | undefined},
): boolean {
    return (
        (old_status.status_text ?? "").trim() !== new_status.status_text.trim() ||
        !same_emoji(old_status.emoji, new_status.emoji)
    );
}

// Whether the form has just what the suggestion fills it with.
export function status_matches_suggestion(
    status: {status_text: string; emoji: StatusEmoji | undefined},
    suggestion: StatusSuggestion,
): boolean {
    return (
        status.status_text.trim() === suggestion.status_text &&
        same_emoji(status.emoji, suggestion.emoji)
    );
}

// The request for a status. Every field goes, so that the request
// sets the whole status.
export function status_update(status: {
    status_text: string;
    emoji: StatusEmoji | undefined;
}): UserStatusUpdate {
    return {
        status_text: status.status_text.trim(),
        emoji_name: status.emoji?.emoji_name ?? "",
        emoji_code: status.emoji?.emoji_code ?? "",
        reaction_type: status.emoji?.reaction_type ?? "unicode_emoji",
    };
}

export const cleared_status: UserStatusUpdate = status_update({
    status_text: "",
    emoji: undefined,
});
