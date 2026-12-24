// The emoji the user uses often, from the reactions on the loaded
// messages, as in zulip/zulip's web/src/emoji_frequency.ts and
// emoji_frequency_data.ts (Apache-2.0). The emoji picker shows them
// first, and typeaheads favor them.

import {is_user_muted} from "../muted_users.ts";
import type {AppState, Message} from "../state/types.ts";
import {is_topic_muted} from "../state/user_topics.ts";

import type {EmojiItem} from "./emoji_matching.ts";
import {popular_emojis} from "./emoji_matching.ts";

const EMOJI_PICKER_ROW_LENGTH = 6;
const MAX_FREQUENTLY_USED_EMOJIS = 5 * EMOJI_PICKER_ROW_LENGTH;
const CURRENT_USER_REACTION_WEIGHT = 1;
// Another user's reaction counts a fifth of the user's own.
const OTHER_USER_REACTION_WEIGHT = CURRENT_USER_REACTION_WEIGHT / 5;
const POPULAR_EMOJIS_BONUS_WEIGHT = 2.4 * CURRENT_USER_REACTION_WEIGHT;
// Caps how much all other users' reactions count together.
const OTHERS_SCORE_CAP = 40 * CURRENT_USER_REACTION_WEIGHT;
// A row starts only with an emoji at least this good, and continues
// with emoji at least half as good as one reaction.
const MINIMUM_SCORE_TO_DISPLAY_ROW = 1.5 * CURRENT_USER_REACTION_WEIGHT;
const MINIMUM_SCORE_TO_BE_PART_OF_ROW = 0.5;

type ReactionUsage = {
    emoji_type: string;
    emoji_code: string;
    message_count: number;
    current_user_message_count: number;
};

// Reactions in muted channels and topics, and by muted users, do
// not count.
function is_ignored(message: Message, state: Pick<AppState, "channels" | "user_topics">): boolean {
    return (
        message.type === "stream" &&
        (state.channels[message.stream_id]?.is_muted === true ||
            is_topic_muted(state, message.stream_id, message.topic))
    );
}

export function get_frequently_used_emojis(
    state: Pick<
        AppState,
        "messages" | "channels" | "user_topics" | "current_user_id" | "muted_users"
    >,
): EmojiItem[] {
    const popular_keys = new Set(
        popular_emojis.map(({emoji_type, emoji_code}) => `${emoji_type},${emoji_code}`),
    );
    const usage = new Map<string, ReactionUsage>();
    for (const message of Object.values(state.messages)) {
        // First, as most messages have none, and it takes the least.
        if (message.reactions.length === 0 || is_ignored(message, state)) {
            continue;
        }
        const counted = new Set<string>();
        for (const reaction of message.reactions) {
            if (is_user_muted(state, reaction.user_id)) {
                continue;
            }
            const key = `${reaction.reaction_type},${reaction.emoji_code}`;
            let emoji_usage = usage.get(key);
            if (emoji_usage === undefined) {
                emoji_usage = {
                    emoji_type: reaction.reaction_type,
                    emoji_code: reaction.emoji_code,
                    message_count: 0,
                    current_user_message_count: 0,
                };
                usage.set(key, emoji_usage);
            }
            if (!counted.has(key)) {
                counted.add(key);
                emoji_usage.message_count += 1;
            }
            if (reaction.user_id === state.current_user_id) {
                emoji_usage.current_user_message_count += 1;
            }
        }
    }

    let others_count_for_all_emoji = 0;
    for (const emoji_usage of usage.values()) {
        others_count_for_all_emoji +=
            emoji_usage.message_count - emoji_usage.current_user_message_count;
    }
    const others_weight = Math.min(
        OTHER_USER_REACTION_WEIGHT,
        OTHERS_SCORE_CAP / others_count_for_all_emoji,
    );
    const scored = [...usage]
        .map(([key, emoji_usage]) => {
            const mine = emoji_usage.current_user_message_count;
            const others = emoji_usage.message_count - mine;
            const score =
                CURRENT_USER_REACTION_WEIGHT * Math.max(mine - 0.5, 0) +
                others_weight * Math.max(others - 0.5, 0) +
                (popular_keys.has(key) ? POPULAR_EMOJIS_BONUS_WEIGHT : 0);
            return {emoji_type: emoji_usage.emoji_type, emoji_code: emoji_usage.emoji_code, score};
        })
        .toSorted((a, b) => b.score - a.score);

    const result: EmojiItem[] = [];
    for (const [index, {emoji_type, emoji_code, score}] of scored.entries()) {
        const threshold =
            index % EMOJI_PICKER_ROW_LENGTH === 0
                ? MINIMUM_SCORE_TO_DISPLAY_ROW
                : MINIMUM_SCORE_TO_BE_PART_OF_ROW;
        if (result.length === MAX_FREQUENTLY_USED_EMOJIS || score < threshold) {
            break;
        }
        result.push({emoji_type, emoji_code});
    }
    return result;
}
