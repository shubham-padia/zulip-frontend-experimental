// A message's reactions, one group per emoji, as Zulip's
// web/src/reactions.ts shows them.

import {$t} from "../i18n.ts";
import type {Reaction} from "../state/types.ts";

export type ReactionGroup = Omit<Reaction, "user_id"> & {
    // Identifies the emoji: the same emoji can have several names.
    key: string;
    user_ids: number[];
};

// Groups in the order their emoji were first used.
export function group_reactions(reactions: readonly Reaction[]): ReactionGroup[] {
    const groups = new Map<string, ReactionGroup>();
    for (const {user_id, ...emoji} of reactions) {
        const key = `${emoji.reaction_type},${emoji.emoji_code}`;
        const group = groups.get(key);
        if (group === undefined) {
            groups.set(key, {...emoji, key, user_ids: [user_id]});
        } else {
            group.user_ids.push(user_id);
        }
    }
    return groups.values().toArray();
}

// Who reacted, such as "You (click to remove), Iago and King Hamlet
// reacted with :+1:".
export function reaction_title(
    group: ReactionGroup,
    current_user_id: number,
    full_name: (user_id: number) => string | undefined,
): string {
    const usernames = group.user_ids
        .filter((user_id) => user_id !== current_user_id)
        .map((user_id) => full_name(user_id) ?? $t({defaultMessage: "Unknown user"}));
    const current_user_reacted = usernames.length !== group.user_ids.length;
    const emoji_name = `:${group.emoji_name}:`;

    if (group.user_ids.length === 1) {
        if (current_user_reacted) {
            return $t(
                {defaultMessage: "You (click to remove) reacted with {emoji_name}"},
                {emoji_name},
            );
        }
        return $t(
            {defaultMessage: "{username} reacted with {emoji_name}"},
            {emoji_name, username: usernames[0]},
        );
    }
    if (group.user_ids.length === 2 && current_user_reacted) {
        return $t(
            {
                defaultMessage:
                    "You (click to remove) and {other_username} reacted with {emoji_name}",
            },
            {emoji_name, other_username: usernames[0]},
        );
    }
    const context = {
        emoji_name,
        comma_separated_usernames: usernames.slice(0, -1).join(", "),
        last_username: usernames.at(-1),
    };
    if (current_user_reacted) {
        return $t(
            {
                defaultMessage:
                    "You (click to remove), {comma_separated_usernames} and {last_username} reacted with {emoji_name}",
            },
            context,
        );
    }
    return $t(
        {
            defaultMessage:
                "{comma_separated_usernames} and {last_username} reacted with {emoji_name}",
        },
        context,
    );
}
