import type {AppState, ChannelInfo} from "./types.ts";

// A channel the current user can see, whether or not they are
// subscribed to it.
export function get_channel_info(
    state: Pick<AppState, "channels" | "unsubscribed_channels">,
    channel_id: number,
): ChannelInfo | undefined {
    return state.channels[channel_id] ?? state.unsubscribed_channels[channel_id];
}
