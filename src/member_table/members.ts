// The users and groups in a group, or the subscribers of a channel:
// their names, their order and which of them match a query, for the
// lists that show them.

import {$t} from "../i18n.ts";
import {compare_text} from "../settings/sections/table_sort.ts";
import {plain_users} from "../state/plain_state.ts";
import type {AppState, User, UserGroup} from "../state/types.ts";
import {get_display_group_name} from "../state/user_groups.ts";
import {query_matches_group_name, query_matches_person} from "../typeahead/person_suggestions.ts";

export type Member =
    | {type: "group"; id: number; group: UserGroup}
    // The user is undefined if the current user cannot see them.
    | {type: "user"; id: number; user: User | undefined};

export function make_members(
    {
        group_ids = [],
        user_ids,
    }: {group_ids?: readonly number[] | undefined; user_ids: Iterable<number>},
    state: Pick<AppState, "users" | "user_groups">,
): Member[] {
    const users = plain_users(state);
    return [
        ...group_ids.flatMap((id): Member[] => {
            const group = state.user_groups[id];
            return group === undefined ? [] : [{type: "group", id, group}];
        }),
        ...[...user_ids].map((id): Member => ({type: "user", id, user: users[id]})),
    ];
}

// The user's and the group's id can be the same.
export function member_key(member: Pick<Member, "type" | "id">): string {
    return `${member.type}:${member.id}`;
}

export function member_name(member: Member): string {
    return member.type === "group"
        ? get_display_group_name(member.group.name)
        : (member.user?.full_name ?? $t({defaultMessage: "Unknown user"}));
}

export function member_matches(member: Member, query: string): boolean {
    if (member.type === "group") {
        return query_matches_group_name(query, member.group);
    }
    return (
        member.user !== undefined && query_matches_person(query, {type: "user", user: member.user})
    );
}

// As member_matches, for a search that must also tell that nobody
// matches: "co" is in every address that ends in ".com".
export function member_matches_apart_from_domain(member: Member, query: string): boolean {
    if (!member_matches(member, query)) {
        return false;
    }
    if (member.type === "group" || member.user === undefined || query.includes("@")) {
        return true;
    }
    const {delivery_email} = member.user;
    const [local_part = ""] = delivery_email?.split("@", 1) ?? [];
    const user = {...member.user, delivery_email: delivery_email === null ? null : local_part};
    return query_matches_person(query, {type: "user", user});
}

export function compare_member_names(a: Member, b: Member): number {
    return compare_text(member_name(a), member_name(b));
}

// Groups first, then the current user, then others by name. Groups stay
// in the order they come in, such as from the widest role to the
// narrowest.
export function compare_members(a: Member, b: Member, current_user_id: number): number {
    const rank = (member: Member): number => {
        if (member.type === "group") {
            return 0;
        }
        if (member.id === current_user_id) {
            return 1;
        }
        return member.user === undefined ? 3 : 2;
    };
    return rank(a) - rank(b) || (a.type === "group" ? 0 : compare_member_names(a, b));
}
