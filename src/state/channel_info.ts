import type {AppState, Channel, ChannelInfo} from "./types.ts";

// A channel the current user can see, whether or not they are
// subscribed to it.
export function get_channel_info(
    state: Pick<AppState, "channels" | "unsubscribed_channels">,
    channel_id: number,
): ChannelInfo | undefined {
    return state.channels[channel_id] ?? state.unsubscribed_channels[channel_id];
}

// A channel the current user can see, archived channels included,
// for the names and colors of old messages and narrows.
export function get_any_channel(
    state: Pick<AppState, "channels" | "unsubscribed_channels" | "archived_channels">,
    channel_id: number,
): ChannelInfo | Channel | undefined {
    return get_channel_info(state, channel_id) ?? state.archived_channels[channel_id];
}

// The channel's own color, for a channel the user is subscribed to,
// or was before it was archived.
export function subscribed_channel_color(
    state: Pick<AppState, "channels" | "unsubscribed_channels" | "archived_channels">,
    channel_id: number,
): string | undefined {
    const channel = get_any_channel(state, channel_id);
    return channel !== undefined && "color" in channel ? channel.color : undefined;
}
