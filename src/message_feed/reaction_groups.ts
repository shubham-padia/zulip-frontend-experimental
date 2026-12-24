// A message's reactions, one group per emoji, as Zulip's
// web/src/reactions.ts shows them.

import {$t, $t_parts, intl} from "../i18n.ts";
import {get_display_full_name} from "../people.ts";
import type {AppState, Reaction} from "../state/types.ts";

export type ReactionGroup = Omit<Reaction, "user_id"> & {
    // Identifies the emoji: the same emoji can have several names.
    key: string;
    user_ids: number[];
};

type ReactionState = Pick<
    AppState,
    "users" | "current_user_id" | "muted_users" | "realm" | "user_settings"
>;

// Groups in the order their emoji were first used. A user counts
// once per emoji, even if the server repeats their reaction.
export function group_reactions(reactions: readonly Reaction[]): ReactionGroup[] {
    const groups = new Map<string, ReactionGroup>();
    for (const {user_id, ...emoji} of reactions) {
        const key = `${emoji.reaction_type},${emoji.emoji_code}`;
        const group = groups.get(key);
        if (group === undefined) {
            groups.set(key, {...emoji, key, user_ids: [user_id]});
        } else if (!group.user_ids.includes(user_id)) {
            group.user_ids.push(user_id);
        }
    }
    return groups.values().toArray();
}

// Who reacted, such as "You (click to remove), Iago and King Hamlet
// reacted with :+1:".
export function reaction_title(group: ReactionGroup, state: ReactionState): string {
    const usernames = group.user_ids
        .filter((user_id) => user_id !== state.current_user_id)
        .map((user_id) => get_display_full_name(user_id, state));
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

// As the web app's check_should_display_reactors: a message with at
// most this many reactions, counting every user's, names who reacted
// in its pills, if the user's settings ask for it.
const MAX_REACTIONS_TO_NAME_REACTORS = 3;

export function should_display_reactors(
    groups: readonly ReactionGroup[],
    state: ReactionState,
): boolean {
    const total = groups.reduce((sum, group) => sum + group.user_ids.length, 0);
    return (
        state.user_settings.display_emoji_reaction_users && total <= MAX_REACTIONS_TO_NAME_REACTORS
    );
}

// What a pill shows after its emoji, as the web app's get_vote_list:
// the names of who reacted, "You" for the current user, or else how
// many did.
export function reaction_vote_list(
    group: ReactionGroup,
    display_reactors: boolean,
    state: ReactionState,
): string[] {
    if (!display_reactors) {
        return [String(group.user_ids.length)];
    }
    return group.user_ids.map((user_id) =>
        user_id === state.current_user_id
            ? $t({defaultMessage: "You"})
            : get_display_full_name(user_id, state),
    );
}

// The line that names who reacted to a message of the user's names all
// of them, up to this many.
const MAX_REACTORS_TO_NAME = 3;

type ReactorsPart = {text: string; is_name: boolean};

// Who reacted to a message of the user's, such as "Iago and King Hamlet
// reacted to your message". The user's own reactions count only where
// nobody else reacted.
export function reactors_parts(
    reactions: readonly Reaction[],
    state: ReactionState,
): ReactorsPart[] {
    const user_ids = [...new Set(reactions.map((reaction) => reaction.user_id))].filter(
        (user_id) => user_id !== state.current_user_id,
    );
    const names = user_ids.map((user_id) => get_display_full_name(user_id, state));
    const bold = {
        b: (chunks: (string | ReactorsPart)[]): ReactorsPart => ({
            text: chunks.map((chunk) => (typeof chunk === "string" ? chunk : chunk.text)).join(""),
            is_name: true,
        }),
    };
    let parts: (string | ReactorsPart)[];
    if (names.length === 0) {
        parts = $t_parts<ReactorsPart>(
            {defaultMessage: "<b>You</b> reacted to your message"},
            bold,
        );
    } else if (names.length <= MAX_REACTORS_TO_NAME) {
        parts = $t_parts<ReactorsPart>(
            {defaultMessage: "<b>{names}</b> reacted to your message"},
            {...bold, names: intl.formatList(names)},
        );
    } else {
        const named = names.slice(0, MAX_REACTORS_TO_NAME - 1);
        parts = $t_parts<ReactorsPart>(
            {
                defaultMessage:
                    "<b>{names}</b> and {count, plural, one {# other} other {# others}} reacted to your message",
            },
            {
                ...bold,
                names: intl.formatList(named, {type: "unit"}),
                count: names.length - named.length,
            },
        );
    }
    return parts.map((part) => (typeof part === "string" ? {text: part, is_name: false} : part));
}
