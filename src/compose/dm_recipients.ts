// The suggestions and pill changes of the compose box's direct
// message recipient field, as zulip/zulip's composebox_typeahead.ts
// (get_pm_people and set_recipient_from_typeahead, Apache-2.0).

import {plain_users} from "../state/plain_state.ts";
import type {AppState} from "../state/types.ts";
import {get_recursive_group_members} from "../state/user_groups.ts";
import type {GroupItem, Recency, UserItem} from "../typeahead/people_ranking.ts";
import type {SuggestionState} from "../typeahead/person_suggestions.ts";
import {get_person_suggestions} from "../typeahead/person_suggestions.ts";
import {is_numeric_string} from "../util.ts";

export type DmRecipientSuggestion = UserItem | GroupItem;

// The people and groups to offer for query, with user_ids already
// chosen. Only people the user may message together with them are
// offered, and the user only while no one is chosen, which would
// otherwise fade the conversation.
export function get_dm_recipient_suggestions(
    query: string,
    state: SuggestionState,
    options: {
        user_ids: readonly number[];
        recency: Recency;
        stream_id: number | undefined;
        topic: string | undefined;
    },
): DmRecipientSuggestion[] {
    const suggestions = get_person_suggestions(query, state, {
        want_broadcast: false,
        is_dm: true,
        groups: "dm",
        stream_id: options.stream_id,
        topic: options.topic,
        recency: options.recency,
        exclude_user_ids: options.user_ids,
        dm_permission_recipient_ids: options.user_ids,
    });
    const result: DmRecipientSuggestion[] = [];
    // Without want_broadcast, there are no wildcard mentions.
    for (const suggestion of suggestions) {
        if (suggestion.type === "user_group") {
            result.push(suggestion);
        } else if (
            suggestion.type === "user" &&
            (suggestion.user.user_id !== state.current_user_id || options.user_ids.length === 0)
        ) {
            result.push(suggestion);
        }
    }
    return result;
}

// The recipients after picking item: a person, or a group's active
// members other than the user and those already chosen. As
// compose_pm_pill.set_from_typeahead, picking someone else when only
// the user is chosen replaces the user.
export function add_dm_recipient(
    current_user_ids: readonly number[],
    item: DmRecipientSuggestion,
    state: Pick<AppState, "users" | "user_groups" | "current_user_id">,
): number[] {
    const only_self =
        current_user_ids.length === 1 && current_user_ids[0] === state.current_user_id;
    const user_ids =
        only_self && (item.type !== "user" || item.user.user_id !== state.current_user_id)
            ? []
            : current_user_ids;
    if (item.type === "user") {
        return user_ids.includes(item.user.user_id)
            ? [...user_ids]
            : [...user_ids, item.user.user_id];
    }
    const result = [...user_ids];
    for (const user_id of get_recursive_group_members(item.group, state)) {
        if (
            state.users[user_id]?.is_active === true &&
            user_id !== state.current_user_id &&
            !result.includes(user_id)
        ) {
            result.push(user_id);
        }
    }
    return result;
}

function find_user_id(text: string, state: Pick<AppState, "users">): number | undefined {
    if (is_numeric_string(text)) {
        return state.users[Number(text)]?.user_id;
    }
    const key = text.toLowerCase();
    return Object.values(plain_users(state)).find(
        (user) => user.email.toLowerCase() === key || user.delivery_email?.toLowerCase() === key,
    )?.user_id;
}

// The recipients after the user typed or pasted text, and what is
// left of it: as input_pill's insertManyPills, each item of a comma
// or line separated list that names a person who is not chosen yet
// becomes a pill, and the others stay as text to fix. The web app
// takes user ids, as its pills copy; emails are taken too, since
// people paste them.
export function add_dm_recipients_from_text(
    user_ids: readonly number[],
    text: string,
    state: Pick<AppState, "users" | "user_groups" | "current_user_id">,
): {user_ids: number[]; rest: string} {
    let result = [...user_ids];
    const rest: string[] = [];
    for (const item of text.split(/[,\n]/)) {
        const trimmed = item.trim();
        if (trimmed === "") {
            continue;
        }
        const user_id = find_user_id(trimmed, state);
        const user = user_id === undefined ? undefined : state.users[user_id];
        if (user === undefined || result.includes(user.user_id)) {
            rest.push(trimmed);
        } else {
            result = add_dm_recipient(result, {type: "user", user}, state);
        }
    }
    return {user_ids: result, rest: rest.join(", ")};
}
