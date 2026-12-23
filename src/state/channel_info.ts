import {lower_same, name_key} from "../util.ts";

import {is_subscribed_channel} from "./initial_state.ts";
import type {AppState, Channel, ChannelInfo} from "./types.ts";

type ChannelsState = Pick<AppState, "channels" | "unsubscribed_channels" | "archived_channels">;

// A channel the current user can see, whether or not they are
// subscribed to it.
export function get_channel_info(
    state: Pick<AppState, "channels" | "unsubscribed_channels">,
    channel_id: number,
): ChannelInfo | undefined {
    return state.channels[channel_id] ?? state.unsubscribed_channels[channel_id];
}

// A channel the user can see, subscribed, not, or archived.
export function find_channel(
    state: ChannelsState,
    channel_id: number,
): ChannelInfo | Channel | undefined {
    return (
        state.channels[channel_id] ??
        state.unsubscribed_channels[channel_id] ??
        state.archived_channels[channel_id]
    );
}

// Every channel the user can see: those they are subscribed to, the
// others, and archived ones.
export function get_unsorted_subs(state: ChannelsState): (ChannelInfo | Channel)[] {
    return [
        ...Object.values(state.channels),
        ...Object.values(state.unsubscribed_channels),
        ...Object.values(state.archived_channels),
    ];
}

// The channel with a name. Channel names are unique regardless of
// case.
export function get_sub(name: string, state: ChannelsState): ChannelInfo | Channel | undefined {
    return get_unsorted_subs(state).find((channel) => lower_same(channel.name, name));
}

// The channel with a name, or that had it before it was renamed.
export function get_sub_by_name(
    name: string,
    state: ChannelsState & Pick<AppState, "channel_ids_by_old_name">,
): ChannelInfo | Channel | undefined {
    const channel = get_sub(name, state);
    if (channel !== undefined) {
        return channel;
    }
    const channel_id = state.channel_ids_by_old_name[name_key(name)];
    return channel_id === undefined ? undefined : find_channel(state, channel_id);
}

// The newest message of a topic that this client knows of.
export function newest_known_message_id(
    state: Pick<AppState, "topics">,
    channel_id: number,
    topic: string,
): number | undefined {
    return state.topics[channel_id]?.find((summary) => lower_same(summary.topic, topic))
        ?.max_message_id;
}

// The channels the user is subscribed to, archived ones included, as
// the web app's stream_data.subscribed_subs.
export function subscribed_channels(
    state: Pick<AppState, "channels" | "archived_channels">,
): Channel[] {
    return [...Object.values(state.channels), ...Object.values(state.archived_channels)].filter(
        (channel) => is_subscribed_channel(channel),
    );
}

// The color the user gave a channel they are subscribed to, archived
// or not.
export function subscription_color(
    state: Pick<AppState, "channels" | "archived_channels">,
    channel_id: number,
): string | undefined {
    return subscribed_channel(state, channel_id)?.color;
}

// Whether the user is subscribed to the channel, archived or not.
export function is_subscribed_to(
    state: Pick<AppState, "channels" | "archived_channels">,
    channel_id: number,
): boolean {
    return subscribed_channel(state, channel_id) !== undefined;
}

// The channel if the user is subscribed to it, archived or not. As the
// web app, the Inbox and Recent conversations show the topics of
// archived channels, which the left sidebar leaves out.
export function subscribed_channel(
    state: Pick<AppState, "channels" | "archived_channels">,
    channel_id: number,
): Channel | undefined {
    const channel = state.channels[channel_id] ?? state.archived_channels[channel_id];
    return channel !== undefined && is_subscribed_channel(channel) ? channel : undefined;
}

// The language of code blocks that name none, in messages to the
// channel or, without one, in direct messages. As Zulip's
// settings_components.get_default_code_block_language.
export function default_code_block_language(
    state: Pick<AppState, "channels" | "unsubscribed_channels" | "realm">,
    channel_id: number | undefined,
): string {
    const channel = channel_id === undefined ? undefined : get_channel_info(state, channel_id);
    return channel === undefined || channel.default_code_block_language === ""
        ? state.realm.realm_default_code_block_language
        : channel.default_code_block_language;
}
