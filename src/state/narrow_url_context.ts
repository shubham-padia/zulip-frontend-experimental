import type {NarrowTermContext} from "../narrow_terms.ts";
import {name_key} from "../util.ts";

import {find_channel} from "./channel_info.ts";
import {find_channel_by_name, find_users_by_name} from "./find_by_name.ts";
import {plain_users} from "./plain_state.ts";
import type {AppState} from "./types.ts";

// What narrow URLs and search terms need to know about channels and
// users, read from the app state when a URL is built or parsed.
export function make_narrow_url_context(state: AppState): NarrowTermContext {
    return {
        // Archived channels keep their names in links, as in Zulip.
        channel_name: (channel_id) => find_channel(state, channel_id)?.name,
        // Zulip looks up channels by name without regard to case.
        channel_id_by_name: (name) => find_channel_by_name(state, name)?.stream_id,
        channel_id_by_old_name: (name) => state.channel_ids_by_old_name[name_key(name)],
        user_full_name: (user_id) => state.users[user_id]?.full_name,
        // As the web app's search, an email, or a full name only one
        // user has, without regard to case.
        user_id_by_email_or_name(text) {
            const key = text.toLowerCase();
            const by_email = Object.values(plain_users(state)).find(
                (user) =>
                    user.email.toLowerCase() === key || user.delivery_email?.toLowerCase() === key,
            );
            if (by_email !== undefined) {
                return by_email.user_id;
            }
            const by_name = find_users_by_name(state, text);
            return by_name.length === 1 ? by_name[0]!.user_id : undefined;
        },
        get current_user_id() {
            return state.current_user_id;
        },
    };
}
