import {is_subscribed_channel} from "./initial_state.ts";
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

// The color the user gave a channel they are subscribed to, archived
// or not.
export function subscription_color(
    state: Pick<AppState, "channels" | "archived_channels">,
    channel_id: number,
): string | undefined {
    const channel = state.channels[channel_id] ?? state.archived_channels[channel_id];
    return channel !== undefined && is_subscribed_channel(channel) ? channel.color : undefined;
}

// Whether the user is subscribed to the channel, archived or not.
export function is_subscribed_to(
    state: Pick<AppState, "channels" | "archived_channels">,
    channel_id: number,
): boolean {
    const archived = state.archived_channels[channel_id];
    return (
        state.channels[channel_id] !== undefined ||
        (archived !== undefined && is_subscribed_channel(archived))
    );
}
