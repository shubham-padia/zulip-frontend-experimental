// Pills of users, user groups and channels for the users to subscribe
// to a channel, as zulip/zulip's web/src/add_subscribers_pill.ts,
// stream_pill.ts and pill_typeahead.ts (Apache-2.0).

import type {CardTarget} from "../popovers/popover_state.ts";
import type {AppActions, AppState, Channel, UserGroup} from "../state/types.ts";
import {get_recursive_group_members} from "../state/user_groups.ts";
import type {GroupItem, UserItem} from "../typeahead/people_ranking.ts";
import {MAX_ITEMS} from "../typeahead/people_ranking.ts";
import {query_matches_group_name, query_matches_person} from "../typeahead/person_suggestions.ts";
import {strcmp} from "../typeahead/typeahead.ts";

export type GroupPill =
    | {type: "user_group"; group_id: number}
    | {type: "user"; user_id: number}
    // Adds the channel's subscribers.
    | {type: "channel"; channel_id: number};

// What a click on the pill shows.
export function group_pill_card(pill: GroupPill): CardTarget {
    if (pill.type === "user_group") {
        return {kind: "user_group", group_id: pill.group_id};
    }
    return pill.type === "user"
        ? {kind: "user_card", user_id: pill.user_id}
        : {kind: "channel_card", channel_id: pill.channel_id};
}

export type ChannelItem = {type: "channel"; channel: Channel};

export type GroupPillSuggestion = UserItem | GroupItem | ChannelItem;

type PillState = Pick<AppState, "users" | "user_groups" | "channels" | "channel_subscribers">;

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

// As pill_typeahead.set_up_combined with stream: a query that starts
// with "#" offers the channels the user is subscribed to, by name.
export function channel_suggestions(
    query: string,
    state: Pick<AppState, "channels">,
    chosen_channel_ids: ReadonlySet<number>,
): ChannelItem[] {
    const name_query = query.trim().slice(1).trim().toLowerCase();
    return Object.values(state.channels)
        .filter(
            (channel) =>
                !chosen_channel_ids.has(channel.stream_id) &&
                channel.name.toLowerCase().includes(name_query),
        )
        .toSorted((a, b) => strcmp(a.name, b.name))
        .slice(0, MAX_ITEMS)
        .map((channel): ChannelItem => ({type: "channel", channel}));
}

// The groups and users the "Add subscribers" input offers: users who
// are not subscribed yet, and groups to add all their members; and
// with include_channels, channels to add their subscribers.
export function subscriber_suggestions(
    query: string,
    state: PillState,
    options: {
        pills: readonly GroupPill[];
        subscriber_ids: ReadonlySet<number>;
        include_channels?: boolean;
    },
): GroupPillSuggestion[] {
    if (options.include_channels === true && query.trimStart().startsWith("#")) {
        return channel_suggestions(query, state, new Set(channel_ids_of_pills(options.pills)));
    }
    return suggestions(query, state, options.pills, {
        is_offered_group: (group) =>
            !(group.is_system_group && ["role:nobody", "role:internet"].includes(group.name)),
        exclude_user_ids: options.subscriber_ids,
    });
}

// The channels that pills name, whose subscribers must be loaded
// before user_ids_of_pills finds them.
export function channel_ids_of_pills(pills: readonly GroupPill[]): number[] {
    return pills.flatMap((pill) => (pill.type === "channel" ? pill.channel_id : []));
}

// Loads the subscribers of channels, and gives the name of one whose
// subscribers could not be loaded, if any.
export async function load_subscribers_of_channels(
    channel_ids: readonly number[],
    state: Pick<AppState, "channels" | "channel_subscribers">,
    actions: Pick<AppActions, "load_channel_subscribers">,
): Promise<string | undefined> {
    // A failure shows in the store.
    await Promise.allSettled(
        channel_ids.map(async (channel_id) => {
            await actions.load_channel_subscribers(channel_id);
        }),
    );
    const failed_id = channel_ids.find(
        (channel_id) => state.channel_subscribers[channel_id]?.status !== "loaded",
    );
    return failed_id === undefined ? undefined : (state.channels[failed_id]?.name ?? "");
}

// The users known to be subscribed to a channel.
export function loaded_subscriber_ids(
    channel_id: number,
    state: Pick<AppState, "channel_subscribers">,
): number[] {
    const subscribed = state.channel_subscribers[channel_id]?.subscribed ?? {};
    return Object.entries(subscribed).flatMap(([user_id, is_subscribed]) =>
        is_subscribed ? Number(user_id) : [],
    );
}

// The users that pills name, with every member of their groups and
// the loaded subscribers of their channels, in the order the pills
// give them. Deactivated users, whom a group or channel may still
// have, are apart: nothing can be done with them.
export function user_ids_of_pills(
    pills: readonly GroupPill[],
    state: PillState,
): {active: number[]; deactivated: number[]} {
    const user_ids = new Set<number>();
    for (const pill of pills) {
        if (pill.type === "user") {
            user_ids.add(pill.user_id);
            continue;
        }
        if (pill.type === "channel") {
            for (const user_id of loaded_subscriber_ids(pill.channel_id, state)) {
                user_ids.add(user_id);
            }
            continue;
        }
        const group = state.user_groups[pill.group_id];
        if (group !== undefined) {
            for (const user_id of get_recursive_group_members(group, state)) {
                user_ids.add(user_id);
            }
        }
    }
    const with_active = (is_active: boolean): number[] =>
        [...user_ids].filter((user_id) => state.users[user_id]?.is_active === is_active);
    return {active: with_active(true), deactivated: with_active(false)};
}

export function pill_of_suggestion(item: GroupPillSuggestion): GroupPill {
    if (item.type === "user_group") {
        return {type: "user_group", group_id: item.group.id};
    }
    if (item.type === "channel") {
        return {type: "channel", channel_id: item.channel.stream_id};
    }
    return {type: "user", user_id: item.user.user_id};
}
