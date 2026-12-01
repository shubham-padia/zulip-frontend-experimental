// Pills of users and user groups, for the settings that take them:
// group settings, such as "Who can post to this channel", and the
// users to subscribe to a channel. They follow zulip/zulip's
// web/src/group_setting_pill.ts, add_subscribers_pill.ts and
// pill_typeahead.ts (Apache-2.0). See
// https://zulip.com/api/group-setting-values.

import type {AppState, GroupSettingValue, UserGroup} from "../state/types.ts";
import {get_recursive_group_members} from "../state/user_groups.ts";
import type {GroupItem, UserItem} from "../typeahead/people_ranking.ts";
import {MAX_ITEMS} from "../typeahead/people_ranking.ts";
import {query_matches_group_name, query_matches_person} from "../typeahead/person_suggestions.ts";
import {strcmp} from "../typeahead/typeahead.ts";

export type GroupPill = {type: "user_group"; group_id: number} | {type: "user"; user_id: number};

export type GroupPillSuggestion = UserItem | GroupItem;

type PillState = Pick<AppState, "users" | "user_groups">;

function system_group_id(state: PillState, name: string): number | undefined {
    return Object.values(state.user_groups).find(
        (group) => group.is_system_group && group.name === name,
    )?.id;
}

// The pills that show a group setting's value: its groups, then its
// users. Nobody's group shows as no pills.
export function pills_from_group_setting(value: GroupSettingValue, state: PillState): GroupPill[] {
    if (typeof value === "number") {
        return value === system_group_id(state, "role:nobody")
            ? []
            : [{type: "user_group", group_id: value}];
    }
    return [
        ...value.direct_subgroups.map((group_id): GroupPill => ({type: "user_group", group_id})),
        ...value.direct_members.map((user_id): GroupPill => ({type: "user", user_id})),
    ];
}

// The group setting value of pills, as the web app sends it: a lone
// group as its id, no pills as nobody's group, and anything else as
// its users and groups.
export function group_setting_from_pills(
    pills: readonly GroupPill[],
    state: PillState,
): GroupSettingValue {
    const [only] = pills;
    if (pills.length === 1 && only?.type === "user_group") {
        return only.group_id;
    }
    if (pills.length === 0) {
        return system_group_id(state, "role:nobody") ?? {direct_members: [], direct_subgroups: []};
    }
    return {
        direct_members: pills.flatMap((pill) => (pill.type === "user" ? pill.user_id : [])),
        direct_subgroups: pills.flatMap((pill) =>
            pill.type === "user_group" ? pill.group_id : [],
        ),
    };
}

// The order of system groups in suggestions, widest first, as the
// web app's system_user_groups_list.
const system_group_order = [
    "role:internet",
    "role:everyone",
    "role:members",
    "role:fullmembers",
    "role:moderators",
    "role:administrators",
    "role:owners",
];

function compare_groups(a: UserGroup, b: UserGroup): number {
    if (a.is_system_group !== b.is_system_group) {
        return a.is_system_group ? -1 : 1;
    }
    if (a.is_system_group) {
        return system_group_order.indexOf(a.name) - system_group_order.indexOf(b.name);
    }
    return strcmp(a.name, b.name);
}

function suggestions(
    query: string,
    state: PillState,
    pills: readonly GroupPill[],
    options: {
        is_offered_group: (group: UserGroup) => boolean;
        exclude_user_ids: ReadonlySet<number>;
    },
): GroupPillSuggestion[] {
    const query_text = query.trim();
    const chosen_group_ids = new Set(
        pills.flatMap((pill) => (pill.type === "user_group" ? pill.group_id : [])),
    );
    const chosen_user_ids = new Set(
        pills.flatMap((pill) => (pill.type === "user" ? pill.user_id : [])),
    );
    const groups = Object.values(state.user_groups)
        .filter(
            (group) =>
                !group.deactivated &&
                !chosen_group_ids.has(group.id) &&
                options.is_offered_group(group) &&
                (query_text === "" || query_matches_group_name(query_text, group)),
        )
        .toSorted(compare_groups)
        .map((group): GroupItem => ({type: "user_group", group}));
    const users = Object.values(state.users)
        .filter(
            (user) =>
                user.is_active &&
                !chosen_user_ids.has(user.user_id) &&
                !options.exclude_user_ids.has(user.user_id) &&
                (query_text === "" || query_matches_person(query_text, {type: "user", user})),
        )
        .toSorted((a, b) => strcmp(a.full_name, b.full_name))
        .map((user): UserItem => ({type: "user", user}));
    return [...groups, ...users].slice(0, MAX_ITEMS);
}

// The groups and users a group setting's input offers. The
// server's configuration of the setting says whether everyone's
// group, which includes guests, and the internet's group may hold
// it; nobody's group is having no pills.
export function group_setting_suggestions(
    query: string,
    state: PillState,
    options: {
        pills: readonly GroupPill[];
        allow_everyone_group: boolean;
        allow_internet_group: boolean;
    },
): GroupPillSuggestion[] {
    return suggestions(query, state, options.pills, {
        is_offered_group(group) {
            switch (group.name) {
                case "role:nobody":
                    return !group.is_system_group;
                case "role:everyone":
                    return !group.is_system_group || options.allow_everyone_group;
                case "role:internet":
                    return !group.is_system_group || options.allow_internet_group;
            }
            return true;
        },
        exclude_user_ids: new Set(),
    });
}

// The groups and users the "Add subscribers" input offers: users who
// are not subscribed yet, and groups to add all their members.
export function subscriber_suggestions(
    query: string,
    state: PillState,
    options: {pills: readonly GroupPill[]; subscriber_ids: ReadonlySet<number>},
): GroupPillSuggestion[] {
    return suggestions(query, state, options.pills, {
        is_offered_group: (group) =>
            !(group.is_system_group && ["role:nobody", "role:internet"].includes(group.name)),
        exclude_user_ids: options.subscriber_ids,
    });
}

// The active users that pills name, with every member of their
// groups, in the order the pills give them.
export function user_ids_of_pills(pills: readonly GroupPill[], state: PillState): number[] {
    const user_ids = new Set<number>();
    for (const pill of pills) {
        if (pill.type === "user") {
            user_ids.add(pill.user_id);
            continue;
        }
        const group = state.user_groups[pill.group_id];
        if (group !== undefined) {
            for (const user_id of get_recursive_group_members(group, state)) {
                user_ids.add(user_id);
            }
        }
    }
    return [...user_ids].filter((user_id) => state.users[user_id]?.is_active === true);
}

export function pill_of_suggestion(item: GroupPillSuggestion): GroupPill {
    return item.type === "user_group"
        ? {type: "user_group", group_id: item.group.id}
        : {type: "user", user_id: item.user.user_id};
}
