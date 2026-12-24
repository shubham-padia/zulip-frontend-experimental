// The direct message conversations in the left sidebar, adapted from
// zulip/zulip's web/src/pm_list_data.ts (Apache-2.0).

import type {EmojiDict} from "../emoji/emoji_data.ts";
import {intl} from "../i18n.ts";
import {all_others_muted, is_user_muted} from "../muted_users.ts";
import {narrow_place} from "../narrow_place.ts";
import type {Narrow} from "../narrow_url.ts";
import {
    dm_matches_search_string,
    get_recipient_names,
    is_conversation_with_self,
    pm_lookup_key_from_user_ids,
    user_ids_string_to_ids_array,
} from "../people.ts";
import {dm_conversations_with_local_echoes} from "../state/local_echoes.ts";
import type {PresenceStatus} from "../state/presence.ts";
import {presence_status} from "../state/presence.ts";
import type {AppState, DirectMessage, Message, User} from "../state/types.ts";
import {get_status_emoji} from "../user_status/status_emoji.ts";

// The most recent conversations are shown even when read.
const MAX_CONVERSATIONS = 8;
// Older conversations with unread messages are shown until the list
// has this many conversations.
const MAX_CONVERSATIONS_WITH_UNREAD = 15;

export type DmListItem = {
    // As people.pm_lookup_key_from_user_ids().
    key: string;
    // The other participants, or just the current user.
    user_ids: number[];
    name: string;
    unread_count: number;
    // Whether an unread message of the conversation mentions the user.
    has_unread_mention: boolean;
    is_active: boolean;
    // Whether this is the conversation with oneself, which Zulip marks
    // "(you)".
    is_current_user: boolean;
    is_group: boolean;
    // Of the other participant, in a one-on-one conversation.
    is_bot: boolean;
    is_guest: boolean;
    // The other participant's presence, in a one-on-one conversation.
    presence: PresenceStatus | "deactivated" | undefined;
    // The other participant's status emoji, in a one-on-one
    // conversation with a person.
    status_emoji: EmojiDict | undefined;
};

export type DmList = {
    items: DmListItem[];
    // Whether some conversations are left out until all are shown.
    has_more: boolean;
    more_unread_count: number;
};

type DmListState = Pick<
    AppState,
    | "current_user_id"
    | "users"
    | "muted_users"
    | "recent_dm_conversations"
    | "local_echo_ids"
    | "messages"
    | "unread_direct_message_counts"
    | "unread_direct_messages"
    | "unread_mention_ids"
    | "presences"
    | "realm"
    | "user_settings"
    | "user_status_emoji"
    | "realm_emoji"
>;

// The conversations, by unread count key, that have an unread message
// mentioning the user. Unread mentions are few, so this reads them
// rather than every unread direct message.
function conversations_with_unread_mentions(state: DmListState): Set<string> {
    const conversations = new Set<string>();
    for (const message_id of Object.keys(state.unread_mention_ids)) {
        const conversation = state.unread_direct_messages[Number(message_id)];
        if (conversation !== undefined) {
            conversations.add(conversation);
        }
    }
    return conversations;
}

// The pm_lookup_key_from_user_ids() of the conversation that the narrow shows.
export function active_conversation_key(
    narrow: Narrow | undefined,
    state: Pick<AppState, "current_user_id">,
): string | undefined {
    const {user_ids} = narrow_place(narrow);
    return user_ids === undefined
        ? undefined
        : pm_lookup_key_from_user_ids(user_ids, state.current_user_id);
}

// active_key is the current conversation's pm_lookup_key_from_user_ids(), if
// any; it is always shown, first if it has no messages yet, unless it
// is with someone the client does not know, as from a mistyped URL.
export function get_dm_list(
    state: DmListState,
    options: {active_key: string | undefined; show_all: boolean; search_term: string},
): DmList {
    const keys = dm_conversations_with_local_echoes(state);
    if (
        options.active_key !== undefined &&
        !keys.includes(options.active_key) &&
        user_ids_string_to_ids_array(options.active_key).every(
            (user_id) => state.users[user_id] !== undefined,
        )
    ) {
        keys.unshift(options.active_key);
    }
    const mentioned = conversations_with_unread_mentions(state);

    const items: DmListItem[] = [];
    let more_unread_count = 0;
    let possible_count = 0;
    for (const key of keys) {
        const user_ids = user_ids_string_to_ids_array(key);
        const is_active = key === options.active_key;
        // As pm_conversations.ts, conversations with only muted
        // users are hidden, except the one the user is in.
        if (!is_active && all_others_muted(user_ids, state)) {
            continue;
        }
        const users = user_ids
            .map((user_id) => state.users[user_id])
            .filter((user) => user !== undefined);
        if (options.search_term !== "" && !dm_matches_search_string(users, options.search_term)) {
            continue;
        }
        possible_count += 1;
        const unread_count = state.unread_direct_message_counts[key] ?? 0;
        const includes_deactivated = users.some((user) => !user.is_active);
        const should_show =
            options.show_all ||
            is_active ||
            // Conversations with deactivated users are hidden unless
            // they have unread messages.
            (!(includes_deactivated && unread_count === 0) &&
                (items.length < MAX_CONVERSATIONS ||
                    (unread_count > 0 && items.length < MAX_CONVERSATIONS_WITH_UNREAD)));
        if (!should_show) {
            more_unread_count += unread_count;
            continue;
        }
        const is_group = user_ids.length > 1;
        const user: User | undefined = is_group ? undefined : users[0];
        const is_guest = user?.is_guest === true && !is_user_muted(state, user.user_id);
        items.push({
            key,
            user_ids,
            // As people.format_recipients for the sidebar, such as
            // "Iago, King Hamlet". One guest has a label instead of
            // the "(guest)" of those names.
            name: is_guest
                ? user.full_name
                : intl.formatList(get_recipient_names(user_ids, state), {style: "narrow"}),
            unread_count,
            has_unread_mention: mentioned.has(key),
            is_active,
            is_current_user: is_conversation_with_self(user_ids, state),
            is_group,
            is_bot: user?.is_bot ?? false,
            is_guest,
            presence:
                is_group || user === undefined
                    ? undefined
                    : user.is_active
                      ? presence_status(state, user.user_id)
                      : "deactivated",
            status_emoji:
                user === undefined || user.is_bot
                    ? undefined
                    : get_status_emoji(state, user.user_id),
        });
    }
    return {items, has_more: items.length < possible_count, more_unread_count};
}

// The conversation's last message, one being sent included, if the app
// has it.
export function last_dm(
    state: Pick<
        AppState,
        "current_user_id" | "local_echo_ids" | "messages" | "recent_dm_conversations"
    >,
    key: string,
): DirectMessage | undefined {
    const is_in_conversation = (message: Message | undefined): message is DirectMessage =>
        message?.type === "private" &&
        pm_lookup_key_from_user_ids(message.recipient_ids, state.current_user_id) === key;
    const echo = state.local_echo_ids.map((id) => state.messages[id]).findLast(is_in_conversation);
    if (echo !== undefined) {
        return echo;
    }
    const message = state.messages[state.recent_dm_conversations[key] ?? -1];
    return is_in_conversation(message) ? message : undefined;
}
