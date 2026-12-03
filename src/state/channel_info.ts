import type {AppState, Channel, ChannelInfo} from "./types.ts";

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
    state: Pick<AppState, "channels" | "unsubscribed_channels" | "archived_channels">,
    channel_id: number,
): ChannelInfo | Channel | undefined {
    return (
        state.channels[channel_id] ??
        state.unsubscribed_channels[channel_id] ??
        state.archived_channels[channel_id]
    );
}
