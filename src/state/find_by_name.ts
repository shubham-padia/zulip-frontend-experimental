// People and channels by their name. As the web app, the names are kept in an index,
// so that a message being written does not go through everyone in the
// organization for each name in it.

import {name_key} from "../util.ts";

import {find_channel} from "./channel_info.ts";
import {
    create_kept,
    plain_channels,
    plain_unsubscribed_channels,
    plain_users,
} from "./plain_state.ts";
import type {AppState, ChannelInfo, User} from "./types.ts";

const user_ids_by_name = create_kept((state: Pick<AppState, "users">) => {
    const by_name = new Map<string, number[]>();
    const users = Object.values(plain_users(state));
    for (const {full_name, user_id} of users) {
        const key = full_name.toLowerCase();
        const user_ids = by_name.get(key);
        if (user_ids === undefined) {
            by_name.set(key, [user_id]);
        } else {
            user_ids.push(user_id);
        }
    }
    return by_name;
});

// The users with a name, in any case, as Zulip's
// people.people_by_name_dict.
export function find_users_by_name(state: Pick<AppState, "users">, name: string): User[] {
    return (user_ids_by_name(state).get(name.toLowerCase()) ?? []).flatMap(
        (user_id) => state.users[user_id] ?? [],
    );
}

// Whether several users have this name, so that a mention needs an id.
export function is_duplicate_full_name(state: Pick<AppState, "users">, full_name: string): boolean {
    return (
        find_users_by_name(state, full_name).filter((user) => user.full_name === full_name).length >
        1
    );
}

type ChannelsState = Pick<AppState, "channels" | "unsubscribed_channels" | "archived_channels">;

const channel_ids_by_name = create_kept(
    (state: ChannelsState) =>
        new Map(
            [
                ...Object.values(state.archived_channels),
                ...Object.values(plain_unsubscribed_channels(state)),
                ...Object.values(plain_channels(state)),
            ].map(({name, stream_id}) => [name.toLowerCase(), stream_id]),
        ),
);

// The channel with a name, which only one can have, in any case. As
// Zulip's stream_data.get_sub, with archived channels.
export function get_sub(name: string, state: ChannelsState): ChannelInfo | undefined {
    const channel_id = channel_ids_by_name(state).get(name.toLowerCase());
    return channel_id === undefined ? undefined : find_channel(state, channel_id);
}

// The channel with a name, or that had it before it was renamed.
export function get_sub_by_name(
    name: string,
    state: ChannelsState & Pick<AppState, "channel_ids_by_old_name">,
): ChannelInfo | undefined {
    const channel = get_sub(name, state);
    if (channel !== undefined) {
        return channel;
    }
    const channel_id = state.channel_ids_by_old_name[name_key(name)];
    return channel_id === undefined ? undefined : find_channel(state, channel_id);
}
