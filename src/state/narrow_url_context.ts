import type {NarrowUrlContext} from "../narrow_url.ts";

import type {AppState} from "./types.ts";

// What narrow URLs need to know about channels and users, read from
// the app state when a URL is built or parsed.
export function make_narrow_url_context(state: AppState): NarrowUrlContext {
    return {
        channel_name: (channel_id) => state.channels[channel_id]?.name,
        // Zulip looks up channels by name without regard to case.
        channel_id_by_name(name) {
            const key = name.toLowerCase();
            return Object.values(state.channels).find(
                (channel) => channel.name.toLowerCase() === key,
            )?.stream_id;
        },
        user_full_name: (user_id) => state.users[user_id]?.full_name,
        get current_user_id() {
            return state.current_user_id;
        },
    };
}
