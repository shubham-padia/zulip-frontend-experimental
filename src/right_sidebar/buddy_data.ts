// The user list's data: which users it shows, in which section and in
// what order, as zulip/zulip's web/src/buddy_data.ts and buddy_list.ts
// (Apache-2.0) build the buddy list.

import {createMemo, deep} from "solid-js";

import {intl} from "../i18n.ts";
import type {NarrowPlace} from "../narrow_place.ts";
import {narrow_place} from "../narrow_place.ts";
import type {Narrow} from "../narrow_url.ts";
import {build_people_matcher} from "../people.ts";
import {find_channel} from "../state/channel_info.ts";
import {narrow_key} from "../state/narrow_key.ts";
import {plain_presences, plain_users} from "../state/plain_state.ts";
import type {PresenceStatus} from "../state/presence.ts";
import {presence_status} from "../state/presence.ts";
import type {AppState, GroupSettingValue, User} from "../state/types.ts";
import {is_user_in_setting_group} from "../state/user_groups.ts";

// Below this many active humans, every user is listed, even those the
// server sent no presence for, as presence.update_info_for_small_realm.
const big_realm_count = 250;
// Above this many users, the list without a filter keeps only those
// recently active or in the view, as buddy_data.maybe_shrink_list.
export const max_size_before_shrinking = 600;
// The subscribers of a channel this small are all listed, even those
// not recently active.
export const max_channel_size_to_show_all_subscribers = 75;

type BuddyState = Pick<
    AppState,
    | "users"
    | "current_user_id"
    | "presences"
    | "realm"
    | "user_settings"
    | "muted_user_ids"
    | "channels"
    | "archived_channels"
    | "unsubscribed_channels"
    | "channel_subscribers"
    | "narrows"
    | "messages"
    | "unread_direct_message_counts"
>;

// The state, with plain copies of what the list reads for each user.
export function create_plain_buddy_state(
    state: AppState,
    channel_id: () => number | undefined,
): () => BuddyState {
    const muted_user_ids = createMemo(() => deep(state.muted_user_ids));
    const unread_direct_message_counts = createMemo(() => deep(state.unread_direct_message_counts));
    const realm = createMemo(() => deep(state.realm));
    const channel_subscribers = createMemo(() => {
        const id = channel_id();
        const subscribers = id === undefined ? undefined : state.channel_subscribers[id];
        return id === undefined || subscribers === undefined ? {} : {[id]: deep(subscribers)};
    });
    return () => ({
        users: plain_users(state),
        presences: plain_presences(state),
        muted_user_ids: muted_user_ids(),
        unread_direct_message_counts: unread_direct_message_counts(),
        realm: realm(),
        channel_subscribers: channel_subscribers(),
        current_user_id: state.current_user_id,
        user_settings: state.user_settings,
        channels: state.channels,
        archived_channels: state.archived_channels,
        unsubscribed_channels: state.unsubscribed_channels,
        narrows: state.narrows,
        messages: state.messages,
    });
}

export type BuddyListData = {
    // In a view that is not of a channel or a direct message
    // conversation, the list has one section, without a header.
    hide_headers: boolean;
    // Whether the view is of a channel, whose section is "This
    // channel"; in a direct message conversation it is "This
    // conversation".
    is_channel_view: boolean;
    // Users who sent the topic's loaded messages, in a topic view.
    participants: number[];
    // The channel's subscribers or the conversation's participants.
    users_matching_view: number[];
    others: number[];
    // How many users each section has without a filter and before
    // the list is shortened, for its header.
    counts: {participants: number; users_matching_view: number; others: number};
};

// What the list knows about the current view.
type ViewContext = {
    channel_id: number | undefined;
    // The other participants of a direct message conversation, or
    // the current user in their conversation with themselves.
    dm_user_ids: Set<number>;
    // Users who sent the topic's loaded messages.
    participant_ids: Set<number>;
};

// The channel or conversation whose users the list shows apart from
// the others, if the client knows it and its users.
export function buddy_list_place(
    state: Pick<BuddyState, "channels" | "unsubscribed_channels" | "archived_channels" | "users">,
    narrow: Narrow | undefined,
): NarrowPlace {
    const place = narrow_place(narrow);
    const is_known =
        place.channel_id === undefined
            ? place.user_ids?.every((user_id) => state.users[user_id] !== undefined)
            : find_channel(state, place.channel_id) !== undefined;
    return is_known === true ? place : {};
}

function view_context(state: BuddyState, narrow: Narrow | undefined): ViewContext {
    const {channel_id, topic, user_ids} = buddy_list_place(state, narrow);
    const dm_user_ids = new Set(user_ids);
    const participant_ids = new Set<number>();
    if (narrow !== undefined && channel_id !== undefined && topic !== undefined) {
        const message_ids = state.narrows[narrow_key(narrow)]?.message_ids ?? [];
        for (const message_id of message_ids) {
            const sender_id = state.messages[message_id]?.sender_id;
            if (sender_id !== undefined) {
                participant_ids.add(sender_id);
            }
        }
    }
    return {channel_id, dm_user_ids, participant_ids};
}

// As buddy_data.filter_user_ids: whether the list may show a user at
// all. Bots, muted users, deleted users and users the client does not
// know are never shown; deactivated users only in their direct message conversation.
export function is_listable(
    state: Pick<AppState, "muted_user_ids">,
    user: User | undefined,
    dm_user_ids?: ReadonlySet<number>,
): user is User {
    return (
        user !== undefined &&
        !user.is_bot &&
        !user.is_deleted &&
        (user.is_active || dm_user_ids?.has(user.user_id) === true) &&
        state.muted_user_ids[user.user_id] === undefined
    );
}

// As buddy_data.user_matches_narrow_using_loaded_data: whether a
// message to the view would reach the user.
function matches_view(state: BuddyState, view: ViewContext, user_id: number): boolean {
    if (view.channel_id !== undefined) {
        return state.channel_subscribers[view.channel_id]?.subscribed[user_id] === true;
    }
    if (view.dm_user_ids.size > 0) {
        return view.dm_user_ids.has(user_id) || user_id === state.current_user_id;
    }
    return false;
}

const status_levels: Record<PresenceStatus, number> = {active: 1, idle: 2, offline: 3};

// As buddy_data.level: the current user first, unless searching,
// then active, idle and offline users.
function level(state: BuddyState, user_id: number, is_searching: boolean): number {
    if (user_id === state.current_user_id && !is_searching) {
        return 0;
    }
    return status_levels[presence_status(state, user_id)];
}

function has_unread_direct_messages(state: BuddyState, user_id: number): boolean {
    return (state.unread_direct_message_counts[String(user_id)] ?? 0) > 0;
}

function subscriber_ids(state: BuddyState, channel_id: number): number[] {
    return Object.entries(state.channel_subscribers[channel_id]?.subscribed ?? {})
        .filter(([, is_subscribed]) => is_subscribed)
        .map(([user_id]) => Number(user_id));
}

// As buddy_data.get_filtered_user_id_list and maybe_shrink_list: the
// users to list, before sorting.
function list_user_ids(
    state: BuddyState,
    view: ViewContext,
    filter_text: string,
    listable_ids: number[],
): number[] {
    if (filter_text !== "") {
        // A search looks through every user, not just those recently
        // active.
        const matcher = build_people_matcher(filter_text);
        return listable_ids.filter((user_id) => matcher(state.users[user_id]!));
    }

    const channel_subscriber_ids =
        view.channel_id === undefined ? [] : subscriber_ids(state, view.channel_id);
    const small_channel_ids = new Set(
        channel_subscriber_ids.length <= max_channel_size_to_show_all_subscribers
            ? channel_subscriber_ids
            : [],
    );
    const active_human_count = Object.values(state.users).filter(
        (user) => user.is_active && !user.is_bot,
    ).length;
    let user_ids = listable_ids;
    if (active_human_count >= big_realm_count) {
        // In a big organization, users the server sent no presence
        // for have been away for weeks.
        const candidates = new Set([
            ...Object.keys(state.presences).map(Number),
            state.current_user_id,
            ...view.dm_user_ids,
            ...small_channel_ids,
            ...view.participant_ids,
            ...listable_ids.filter((user_id) => has_unread_direct_messages(state, user_id)),
        ]);
        user_ids = listable_ids.filter((user_id) => candidates.has(user_id));
    }
    if (user_ids.length <= max_size_before_shrinking) {
        return user_ids;
    }
    return user_ids.filter(
        (user_id) =>
            level(state, user_id, false) <= 2 ||
            view.dm_user_ids.has(user_id) ||
            small_channel_ids.has(user_id) ||
            view.participant_ids.has(user_id) ||
            has_unread_direct_messages(state, user_id),
    );
}

export function get_buddy_list_data(
    state: BuddyState,
    narrow: Narrow | undefined,
    filter_text: string,
): BuddyListData {
    const view = view_context(state, narrow);
    const search = filter_text.trim();
    const listable_ids = Object.values(state.users)
        .filter((user) => is_listable(state, user, view.dm_user_ids))
        .map((user) => user.user_id);
    const participant_ids = new Set(
        [...view.participant_ids].filter((user_id) =>
            is_listable(state, state.users[user_id], view.dm_user_ids),
        ),
    );
    const section_of = (user_id: number): keyof BuddyListData["counts"] => {
        if (participant_ids.has(user_id)) {
            return "participants";
        }
        return matches_view(state, view, user_id) ? "users_matching_view" : "others";
    };

    const counts = {participants: 0, users_matching_view: 0, others: 0};
    for (const user_id of listable_ids) {
        counts[section_of(user_id)] += 1;
    }

    const is_searching = search !== "";
    const levels = new Map(
        list_user_ids(state, view, search, listable_ids).map((user_id) => [
            user_id,
            level(state, user_id, is_searching),
        ]),
    );
    // As buddy_data.compare_function, offline users who wait for an
    // answer come before the other offline users.
    const is_waiting = (user_id: number): boolean =>
        levels.get(user_id) === status_levels.offline && has_unread_direct_messages(state, user_id);
    const collator = new Intl.Collator(intl.locale);
    const sorted_ids = levels
        .keys()
        .toArray()
        .toSorted(
            (a, b) =>
                levels.get(a)! - levels.get(b)! ||
                Number(is_waiting(b)) - Number(is_waiting(a)) ||
                collator.compare(state.users[a]!.full_name, state.users[b]!.full_name),
        );
    const sections: Record<keyof BuddyListData["counts"], number[]> = {
        participants: [],
        users_matching_view: [],
        others: [],
    };
    for (const user_id of sorted_ids) {
        sections[section_of(user_id)].push(user_id);
    }

    return {
        hide_headers: view.channel_id === undefined && view.dm_user_ids.size === 0,
        is_channel_view: view.channel_id !== undefined,
        ...sections,
        counts,
    };
}

// As the web app's sidebar_ui.update_invite_user_option: whether the
// user may invite others, by email or with a reusable link. Neither
// setting lets guests in, even through role:everyone.
export function can_invite_to_organization(
    state: Pick<AppState, "realm" | "current_user_id" | "users" | "user_groups">,
): boolean {
    if (state.users[state.current_user_id]?.is_guest !== false) {
        return false;
    }
    const has_permission = (setting_value: GroupSettingValue): boolean =>
        is_user_in_setting_group(setting_value, state.current_user_id, state);
    return (
        has_permission(state.realm.realm_can_invite_users_group) ||
        has_permission(state.realm.realm_create_multiuse_invite_group)
    );
}
