// The subscribers of channels, as zulip/zulip's web/src/peer_data.ts
// (Apache-2.0) keeps them. They are fetched for a channel when the
// user list needs them, then kept current by peer_add and peer_remove
// events.

import type {AppState, ChannelSubscribers} from "./types.ts";

// While the list loads, an event's change is kept as true or false,
// so that it wins over the list, which may be older; once loaded,
// only subscribers are kept.
export function set_subscribed(
    subscribers: ChannelSubscribers,
    user_id: number,
    is_subscribed: boolean,
): void {
    if (is_subscribed || subscribers.status !== "loaded") {
        subscribers.subscribed[user_id] = is_subscribed;
    } else {
        Reflect.deleteProperty(subscribers.subscribed, user_id);
    }
}

// Counts subscribers who joined or left channels, as the web app's
// peer_data.ts does. Must run before apply_peer_change. Where the
// subscribers are loaded, changes they already show are skipped;
// otherwise each event counts.
export function update_subscriber_counts(
    draft: AppState,
    channel_ids: number[],
    user_ids: number[],
    is_subscribed: boolean,
): void {
    for (const channel_id of channel_ids) {
        const channel =
            draft.channels[channel_id] ??
            draft.unsubscribed_channels[channel_id] ??
            draft.archived_channels[channel_id];
        if (channel?.subscriber_count === undefined) {
            continue;
        }
        const subscribers = draft.channel_subscribers[channel_id];
        for (const user_id of user_ids) {
            const known = subscribers?.subscribed[user_id];
            if (is_subscribed && known !== true) {
                channel.subscriber_count += 1;
            } else if (
                !is_subscribed &&
                (known === true || subscribers?.status !== "loaded") &&
                channel.subscriber_count > 0
            ) {
                channel.subscriber_count -= 1;
            }
        }
    }
}

export function apply_peer_change(
    draft: AppState,
    channel_ids: number[],
    user_ids: number[],
    is_subscribed: boolean,
): void {
    for (const channel_id of channel_ids) {
        const subscribers = draft.channel_subscribers[channel_id];
        if (subscribers === undefined) {
            continue;
        }
        for (const user_id of user_ids) {
            set_subscribed(subscribers, user_id, is_subscribed);
        }
    }
    for (const user_id of user_ids) {
        const subscriptions = draft.user_subscriptions[user_id];
        if (subscriptions === undefined) {
            continue;
        }
        for (const channel_id of channel_ids) {
            set_subscribed(subscriptions, channel_id, is_subscribed);
        }
    }
}

// Applies the fetched list of a channel's subscribers, except where an
// event changed one since.
export function set_channel_subscribers(
    subscribers: ChannelSubscribers,
    user_ids: readonly number[],
): void {
    const subscribed: Record<number, boolean> = {
        ...Object.fromEntries(user_ids.map((user_id) => [user_id, true] as const)),
        ...subscribers.subscribed,
    };
    subscribers.subscribed = Object.fromEntries(
        Object.entries(subscribed).filter(([, is_subscribed]) => is_subscribed),
    );
    subscribers.status = "loaded";
}
