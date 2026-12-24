import {lower_same} from "../util.ts";

import type {AppState, Channel, ChannelInfo} from "./types.ts";

type ChannelsState = Pick<AppState, "channels" | "unsubscribed_channels" | "archived_channels">;

export function is_subscribed_channel(channel: ChannelInfo | Channel): channel is Channel {
    return "color" in channel;
}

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

// Every channel the user can see that is not archived, those they are
// subscribed to first.
export function get_unarchived_subs(
    state: Pick<AppState, "channels" | "unsubscribed_channels">,
): ChannelInfo[] {
    return [...Object.values(state.channels), ...Object.values(state.unsubscribed_channels)];
}

// Every channel the user can see, archived ones last.
export function get_unsorted_subs(state: ChannelsState): (ChannelInfo | Channel)[] {
    return [...get_unarchived_subs(state), ...Object.values(state.archived_channels)];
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
export function is_subscribed(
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
// channel or, without one, in direct messages.
export function get_default_code_block_language(
    state: Pick<AppState, "channels" | "unsubscribed_channels" | "realm">,
    channel_id: number | undefined,
): string {
    const channel = channel_id === undefined ? undefined : get_channel_info(state, channel_id);
    return channel === undefined || channel.default_code_block_language === ""
        ? state.realm.realm_default_code_block_language
        : channel.default_code_block_language;
}
