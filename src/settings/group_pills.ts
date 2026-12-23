// Pills of users, user groups and channels for the users to subscribe
// to a channel, as zulip/zulip's web/src/add_subscribers_pill.ts,
// stream_pill.ts and pill_typeahead.ts (Apache-2.0).

import type {CardTarget} from "../popovers/popover_state.ts";
import {get_channel_info} from "../state/channel_info.ts";
import {plain_users} from "../state/plain_state.ts";
import type {AppActions, AppState, ChannelInfo} from "../state/types.ts";
import {get_all_realm_user_groups, get_recursive_group_members} from "../state/user_groups.ts";
import {compare_added_members, suggest_members} from "../typeahead/member_ranking.ts";
import type {GroupItem, UserItem} from "../typeahead/people_ranking.ts";
import {MAX_ITEMS} from "../typeahead/people_ranking.ts";
import {clean_query_lowercase} from "../typeahead/typeahead.ts";
import {sort_streams} from "../typeahead/typeahead_helper.ts";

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

export type ChannelItem = {type: "channel"; channel: ChannelInfo};

export type GroupPillSuggestion = UserItem | GroupItem | ChannelItem;

type PillState = Pick<AppState, "users" | "user_groups" | "channels" | "channel_subscribers">;
type SuggestionState = PillState & {
    unsubscribed_channels: AppState["unsubscribed_channels"];
    realm: Pick<AppState["realm"], "realm_waiting_period_threshold">;
};

// As pill_typeahead.set_up_combined with stream: a query that starts
// with "#" offers every channel the user knows of, by name.
export function channel_suggestions(
    query: string,
    state: Pick<AppState, "channels" | "unsubscribed_channels">,
    chosen_channel_ids: ReadonlySet<number>,
): ChannelItem[] {
    const name_query = clean_query_lowercase(query.trim().slice(1).trim());
    const channels = [
        ...Object.values(state.channels),
        ...Object.values(state.unsubscribed_channels),
    ].filter(
        (channel) =>
            !channel.is_archived &&
            !chosen_channel_ids.has(channel.stream_id) &&
            channel.name.toLowerCase().includes(name_query),
    );
    return sort_streams(channels, name_query, undefined)
        .slice(0, MAX_ITEMS)
        .map((channel): ChannelItem => ({type: "channel", channel}));
}

// The groups and users the "Add subscribers" input offers: users who
// are not subscribed yet, and groups to add all their members; and
// with include_channels, channels to add their subscribers.
export function subscriber_suggestions(
    query: string,
    state: SuggestionState,
    options: {
        pills: readonly GroupPill[];
        subscriber_ids: ReadonlySet<number>;
        include_channels?: boolean;
    },
): GroupPillSuggestion[] {
    if (options.include_channels === true && query.trimStart().startsWith("#")) {
        return channel_suggestions(query, state, new Set(channel_ids_of_pills(options.pills)));
    }
    const chosen_group_ids = new Set(
        options.pills.flatMap((pill) => (pill.type === "user_group" ? pill.group_id : [])),
    );
    const chosen_user_ids = new Set(
        options.pills.flatMap((pill) => (pill.type === "user" ? pill.user_id : [])),
    );
    return suggest_members({
        query,
        groups: get_all_realm_user_groups(state).filter(
            (group) => group.name !== "role:nobody" && !chosen_group_ids.has(group.id),
        ),
        users: Object.values(plain_users(state)).filter(
            (user) =>
                user.is_active &&
                !chosen_user_ids.has(user.user_id) &&
                !options.subscriber_ids.has(user.user_id),
        ),
        compare: (a, b) => compare_added_members(a, b, true),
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
    state: Pick<AppState, "channels" | "unsubscribed_channels" | "channel_subscribers">,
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
    return failed_id === undefined ? undefined : (get_channel_info(state, failed_id)?.name ?? "");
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
