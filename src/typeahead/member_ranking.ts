// The order in which inputs for people and user groups suggest them,
// as sort_users_and_groups_options and its comparisons in
// zulip/zulip's web/src/typeahead_helper.ts (Apache-2.0).

import type {User, UserGroup} from "../state/types.ts";
import {strcmp} from "../util.ts";

import type {GroupItem, UserItem} from "./people_ranking.ts";
import {MAX_ITEMS, group_matching_names} from "./people_ranking.ts";
import {query_matches_group_name, query_matches_person} from "./person_suggestions.ts";
import {clean_query_lowercase, triage_raw} from "./typeahead.ts";

export type MemberItem = UserItem | GroupItem;

type CompareMembers = (a: MemberItem, b: MemberItem) => number;

// For who has a permission: roles first, then groups, then people,
// with bots last. For a permission of a group, its own members come
// before other people.
export function compare_permission_holders(
    a: MemberItem,
    b: MemberItem,
    target_member_ids?: ReadonlySet<number>,
): number {
    if (a.type === "user_group" && b.type === "user_group") {
        if (a.group.is_system_group !== b.group.is_system_group) {
            return a.group.is_system_group ? -1 : 1;
        }
        return a.group.name < b.group.name ? -1 : 1;
    }
    if (a.type !== "user" || b.type !== "user") {
        return a.type === "user_group" ? -1 : 1;
    }
    if (a.user.is_bot !== b.user.is_bot) {
        return a.user.is_bot ? 1 : -1;
    }
    if (target_member_ids !== undefined) {
        const a_is_member = target_member_ids.has(a.user.user_id);
        if (a_is_member !== target_member_ids.has(b.user.user_id)) {
            return a_is_member ? -1 : 1;
        }
    }
    return strcmp(a.user.full_name, b.user.full_name);
}

// Those that match the query, best matches first, and compared among
// equally good ones.
export function rank_members(options: {
    query: string;
    groups: readonly GroupItem[];
    users: readonly UserItem[];
    compare: CompareMembers;
}): MemberItem[] {
    const {query, compare} = options;
    const by_name = triage_raw(query, options.users, (item) => [item.user.full_name]);
    const by_email = triage_raw(query, by_name.no_matches, (item) => [item.user.email]);
    const by_group = triage_raw(query, options.groups, (item) => group_matching_names(item.group));
    const sort = (items: MemberItem[]): MemberItem[] => items.toSorted(compare);
    return [
        ...sort([...by_group.exact_matches, ...by_name.exact_matches, ...by_email.exact_matches]),
        ...sort([
            ...by_group.begins_with_case_insensitive_diacritic_matches,
            ...by_name.begins_with_case_insensitive_diacritic_matches,
            ...by_email.begins_with_case_insensitive_diacritic_matches,
            ...by_group.begins_with_case_sensitive_matches,
            ...by_group.begins_with_case_insensitive_matches,
            ...by_name.begins_with_case_sensitive_matches,
            ...by_name.begins_with_case_insensitive_matches,
            ...by_email.begins_with_case_sensitive_matches,
            ...by_email.begins_with_case_insensitive_matches,
        ]),
        ...sort([
            ...by_group.word_boundary_matches,
            ...by_name.word_boundary_matches,
            ...by_email.word_boundary_matches,
        ]),
        ...sort([...by_group.no_matches, ...by_email.no_matches]),
    ].slice(0, MAX_ITEMS);
}

// For whom to add to a group or a channel: groups first, then people,
// and roles last, except that the members of the organization come
// first for a channel.
export function compare_added_members(a: MemberItem, b: MemberItem, for_channel: boolean): number {
    const place = (item: MemberItem): number => {
        if (item.type === "user") {
            return 2;
        }
        if (for_channel && item.group.name === "role:members") {
            return 0;
        }
        return item.group.is_system_group ? 3 : 1;
    };
    if (place(a) !== place(b)) {
        return place(a) - place(b);
    }
    if (a.type === "user" && b.type === "user") {
        return strcmp(a.user.full_name, b.user.full_name);
    }
    return a.type === "user_group" && b.type === "user_group" && a.group.name < b.group.name
        ? -1
        : 1;
}

// The people and groups to suggest for what is typed. As in Zulip's
// pill_typeahead.set_up_combined, "@" asks for groups only.
export function suggest_members(options: {
    query: string;
    groups: readonly UserGroup[];
    users: readonly User[];
    compare: CompareMembers;
}): MemberItem[] {
    const text = clean_query_lowercase(options.query.trim());
    const groups_only = text.startsWith("@");
    const query = groups_only ? text.slice(1) : text;
    return rank_members({
        query,
        groups: options.groups
            .filter((group) => query_matches_group_name(query, group))
            .map((group) => ({type: "user_group", group})),
        users: groups_only
            ? []
            : options.users
                  .map((user): UserItem => ({type: "user", user}))
                  .filter((item) => query_matches_person(query, item)),
        compare: options.compare,
    });
}
