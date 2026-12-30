// What the user profile asks the data layer to do, as zulip/zulip's
// web/src/user_profile.ts, peer_data.ts and settings_users.ts
// (Apache-2.0) do it.

import {untrack} from "solid-js";

import type {Account} from "../api/client.ts";
import {fetch_presences, fetch_user_presence} from "../api/presence.ts";
import type {ServerPresence} from "../api/register.ts";
import {
    get_subscription_status,
    get_user_channel_ids,
    reactivate_user,
    subscribe_user,
    unsubscribe_user,
    update_user,
    update_user_group_members,
} from "../api/user_profile.ts";

import {get_channel_info} from "./channel_info.ts";
import {set_channel_subscribers} from "./channel_subscribers.ts";
import {set_presences, update_presences} from "./presence.ts";
import type {AppActions, AppState} from "./types.ts";

// As the web app, a thousand years.
const all_presences_history_days = 365 * 1000;

// The feature level of GET /users/{user_id}/channels.
const user_channels_feature_level = 440;

export type PeopleActions = Pick<
    AppActions,
    | "load_user_subscriptions"
    | "subscribe_user"
    | "unsubscribe_user"
    | "set_user_group_member"
    | "update_user"
    | "reactivate_user"
    | "load_user_presence"
    | "load_all_presences"
>;

export function create_people_actions(context: {
    account: Account;
    state: AppState;
    update: (change: (draft: AppState) => void) => void;
    signal: AbortSignal;
}): PeopleActions {
    const {account, state, update, signal} = context;

    function channel_name(channel_id: number): string | undefined {
        return get_channel_info(state, channel_id)?.name;
    }

    // Older servers answer for one channel at a time. The client
    // reads the channels whose subscribers it has, and asks about the
    // others it knows of.
    async function fetch_channel_ids(user_id: number): Promise<number[]> {
        if (state.realm.zulip_feature_level >= user_channels_feature_level) {
            return get_user_channel_ids(account, user_id, signal);
        }
        const channel_ids = [
            ...Object.keys(state.channels),
            ...Object.keys(state.unsubscribed_channels),
        ].map(Number);
        const statuses = await Promise.all(
            channel_ids.map(async (channel_id) => {
                const subscribers = state.channel_subscribers[channel_id];
                if (subscribers?.status === "loaded") {
                    return subscribers.subscribed[user_id] === true;
                }
                return get_subscription_status(account, user_id, channel_id, signal);
            }),
        );
        return channel_ids.filter((_channel_id, index) => statuses[index] === true);
    }

    return {
        async load_user_subscriptions(user_id) {
            // Callers start this from an effect; what it reads is not a
            // dependency of theirs.
            const status = untrack(() => state.user_subscriptions[user_id]?.status);
            if (status !== undefined && status !== "failed") {
                return;
            }
            update((draft) => {
                draft.user_subscriptions[user_id] = {status: "loading", subscribed: {}};
            });
            try {
                const channel_ids = await untrack(async () => fetch_channel_ids(user_id));
                update((draft) => {
                    // Gone if a new register replaced the state.
                    const subscriptions = draft.user_subscriptions[user_id];
                    if (subscriptions !== undefined) {
                        set_channel_subscribers(subscriptions, channel_ids);
                    }
                });
            } catch (error) {
                update((draft) => {
                    const subscriptions = draft.user_subscriptions[user_id];
                    if (subscriptions !== undefined) {
                        subscriptions.status = "failed";
                    }
                });
                throw error;
            }
        },

        async subscribe_user(channel_id, user_id) {
            const name = channel_name(channel_id);
            if (name !== undefined) {
                await subscribe_user(account, name, user_id, signal);
            }
        },

        async unsubscribe_user(channel_id, user_id) {
            const name = channel_name(channel_id);
            if (name !== undefined) {
                await unsubscribe_user(account, name, user_id, signal);
            }
        },

        async set_user_group_member(group_id, user_id, is_member) {
            await update_user_group_members(
                account,
                group_id,
                is_member ? {add: [user_id]} : {delete: [user_id]},
                signal,
            );
        },

        async update_user(user_id, change) {
            await update_user(
                account,
                user_id,
                state.users[user_id]?.is_bot === true,
                change,
                signal,
            );
        },

        async reactivate_user(user_id) {
            await reactivate_user(account, user_id, signal);
        },

        // As user_card_popover.fetch_presence_for_popover.
        async load_user_presence(user_id) {
            let presence: ServerPresence;
            let server_timestamp: number | undefined;
            try {
                ({presence, server_timestamp} = await fetch_user_presence(
                    account,
                    user_id,
                    signal,
                ));
            } catch {
                if (signal.aborted) {
                    return;
                }
                // The server has no presence data for a user who was
                // always invisible, or whose account was imported. As
                // the web app, they count as last active when they
                // joined, so that the card does not ask again.
                const joined_ms = Date.parse(state.users[user_id]?.date_joined ?? "");
                presence = {
                    active_timestamp: Number.isNaN(joined_ms) ? undefined : joined_ms / 1000,
                    idle_timestamp: undefined,
                };
            }
            update((draft) => {
                // A presence event during the request is newer.
                if (draft.presences[user_id]?.active_timestamp === undefined) {
                    update_presences(
                        draft,
                        {[user_id]: presence},
                        server_timestamp ?? Date.now() / 1000,
                    );
                }
            });
        },

        // As settings_users.fetch_presence_user_setting.
        async load_all_presences() {
            if (state.has_all_presences) {
                return;
            }
            const response = await fetch_presences({
                account,
                // The user just opened what asks for this.
                status: "active",
                new_user_input: false,
                last_update_id: -1,
                history_limit_days: all_presences_history_days,
                signal,
            });
            update((draft) => {
                set_presences(
                    draft,
                    response.presences,
                    response.server_timestamp,
                    response.presence_last_update_id,
                );
                draft.has_all_presences = true;
            });
        },
    };
}
