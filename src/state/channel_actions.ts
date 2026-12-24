// Subscribes to channels, loads their subscribers, and changes the
// user's settings of channels and topics, as the web app's
// stream_settings_api.ts, peer_data.ts and user_topics.ts
// (Apache-2.0).

import {untrack} from "solid-js";

import type {SubscriptionProperty} from "../api/channels.ts";
import {
    create_channel,
    get_channel_subscribers,
    subscribe_to_channel,
    unsubscribe_from_channel,
    update_subscription_properties,
} from "../api/channels.ts";
import type {ServerEvent} from "../api/server_events.ts";
import {update_user_topic} from "../api/user_topics.ts";

import type {ActionContext} from "./action_types.ts";
import {
    find_channel,
    get_channel_info,
    is_subscribed_channel,
    subscribed_channel,
} from "./channel_info.ts";
import {set_channel_subscribers} from "./channel_subscribers.ts";
import type {Echo} from "./echo_changes.ts";
import {retry_in_background} from "./retry.ts";
import type {AppActions} from "./types.ts";
import {get_topic_visibility_policy, visibility_policy_number} from "./user_topics.ts";

export function create_channel_actions(
    context: ActionContext,
    {echo_events}: Echo,
): Pick<
    AppActions,
    | "load_channel_subscribers"
    | "subscribe_to_channel"
    | "subscribe_users_to_channel"
    | "unsubscribe_from_channel"
    | "create_channel"
    | "set_subscription_property"
    | "set_subscription_properties"
    | "set_topic_visibility_policy"
> {
    const {account, state, update, signal} = context;

    // The requests for channels' subscribers under way, by channel
    // id, for whoever asks meanwhile to wait for too.
    const subscriber_loads = new Map<number, Promise<void>>();

    async function fetch_channel_subscribers(channel_id: number): Promise<void> {
        update((draft) => {
            draft.channel_subscribers[channel_id] = {status: "loading", subscribed: {}};
        });
        try {
            const user_ids = await get_channel_subscribers(account, channel_id, signal);
            update((draft) => {
                // Gone if a new register replaced the state.
                const subscribers = draft.channel_subscribers[channel_id];
                if (subscribers !== undefined) {
                    set_channel_subscribers(subscribers, user_ids);
                }
            });
        } catch (error) {
            update((draft) => {
                const subscribers = draft.channel_subscribers[channel_id];
                if (subscribers !== undefined) {
                    subscribers.status = "failed";
                }
            });
            throw error;
        }
    }

    async function load_channel_subscribers(channel_id: number): Promise<void> {
        // Callers start this from an effect; the check is not a
        // dependency of theirs.
        const existing = untrack(() => state.channel_subscribers[channel_id]);
        if (existing?.status === "loaded") {
            return;
        }
        // None is of use if a new register replaced the state.
        const loading = existing === undefined ? undefined : subscriber_loads.get(channel_id);
        const load = loading ?? fetch_channel_subscribers(channel_id);
        subscriber_loads.set(channel_id, load);
        try {
            await load;
        } finally {
            if (subscriber_loads.get(channel_id) === load) {
                subscriber_loads.delete(channel_id);
            }
        }
    }

    // The channels whose subscribers are asked for again until they
    // load.
    const subscriber_retries = new Set<number>();

    // As the web app's peer_data.ts, which goes on asking for a
    // channel's subscribers. What shows them tells meanwhile that
    // they failed to load.
    async function retry_channel_subscribers(
        first_error: unknown,
        channel_id: number,
    ): Promise<void> {
        if (subscriber_retries.has(channel_id)) {
            return;
        }
        subscriber_retries.add(channel_id);
        await retry_in_background({
            first_error,
            async request() {
                await load_channel_subscribers(channel_id);
            },
            is_wanted: () => state.channel_subscribers[channel_id]?.status === "failed",
            signal,
        });
        subscriber_retries.delete(channel_id);
    }

    async function set_subscription_properties(
        channel_id: number,
        changes: readonly SubscriptionProperty[],
    ): Promise<void> {
        const event_for = (
            property: SubscriptionProperty["property"],
            value: unknown,
        ): ServerEvent => ({
            id: -1,
            type: "subscription",
            op: "update",
            stream_id: channel_id,
            property,
            value,
        });
        const channel = state.channels[channel_id];
        await echo_events(
            changes.map(({property, value}) => event_for(property, value)),
            changes.map(({property}) => event_for(property, channel?.[property])),
            async () =>
                update_subscription_properties(
                    account,
                    changes.map((change) => ({stream_id: channel_id, ...change})),
                    signal,
                ),
        );
    }

    return {
        async set_topic_visibility_policy(channel_id, topic, policy) {
            const event_for = (visibility_policy: number): ServerEvent => ({
                id: -1,
                type: "user_topic",
                stream_id: channel_id,
                topic_name: topic,
                last_updated: Math.floor(Date.now() / 1000),
                visibility_policy,
            });
            const visibility_policy = visibility_policy_number(policy);
            const previous = visibility_policy_number(
                get_topic_visibility_policy(state, channel_id, topic),
            );
            await echo_events([event_for(visibility_policy)], [event_for(previous)], async () =>
                update_user_topic({
                    account,
                    stream_id: channel_id,
                    topic,
                    visibility_policy,
                    signal,
                }),
            );
        },

        async set_subscription_property(channel_id, change) {
            await set_subscription_properties(channel_id, [change]);
        },

        set_subscription_properties,

        async load_channel_subscribers(channel_id) {
            try {
                await load_channel_subscribers(channel_id);
            } catch (error) {
                void retry_channel_subscribers(error, channel_id);
                throw error;
            }
        },

        // As the web app's stream_settings_components.ts, by the
        // channel's name, which the API takes.
        async subscribe_to_channel(channel_id) {
            const channel = find_channel(state, channel_id);
            if (channel !== undefined && !is_subscribed_channel(channel)) {
                await subscribe_to_channel(account, channel.name, signal);
            }
        },

        async subscribe_users_to_channel(channel_id, user_ids) {
            const channel = get_channel_info(state, channel_id);
            if (channel !== undefined) {
                await subscribe_to_channel(account, channel.name, signal, user_ids);
            }
        },

        async unsubscribe_from_channel(channel_id) {
            const channel = subscribed_channel(state, channel_id);
            if (channel !== undefined) {
                await unsubscribe_from_channel(account, channel.name, signal);
            }
        },

        async create_channel(channel) {
            await create_channel(account, channel, signal);
        },
    };
}
