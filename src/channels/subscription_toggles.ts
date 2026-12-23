// Subscribing to and unsubscribing from channels in a list, which shows
// what the user asked for until the server's event confirms it.

import type {Accessor} from "solid-js";
import {createEffect, createSignal} from "solid-js";

import {error_text} from "../api/error_text.ts";
import {$t} from "../i18n.ts";
import {use_app} from "../state/app_context.ts";
import {is_subscribed_to} from "../state/channel_info.ts";
import type {ChannelInfo} from "../state/types.ts";

export type SubscriptionToggles = {
    toggle: (channel: ChannelInfo) => Promise<void>;
    shows_subscribed: (channel_id: number) => boolean;
    is_pending: (channel_id: number) => boolean;
    // Why the last one failed.
    error: Accessor<string | undefined>;
};

export function create_subscription_toggles(): SubscriptionToggles {
    const {state, actions} = use_app();
    // What the user asked for, by channel id, until the server's
    // subscription event makes the store agree.
    const [pending, set_pending] = createSignal<Readonly<Record<number, boolean>>>({});
    const [error, set_error] = createSignal<string>();
    const is_subscribed = (channel_id: number): boolean => is_subscribed_to(state, channel_id);
    createEffect(
        () =>
            Object.entries(pending())
                .filter(
                    ([channel_id, subscribe]) => is_subscribed(Number(channel_id)) === subscribe,
                )
                .map(([channel_id]) => Number(channel_id)),
        (settled_ids) => {
            if (settled_ids.length > 0) {
                set_pending((current) => {
                    const next = {...current};
                    for (const channel_id of settled_ids) {
                        Reflect.deleteProperty(next, channel_id);
                    }
                    return next;
                });
            }
        },
    );

    async function toggle(channel: ChannelInfo): Promise<void> {
        const channel_id = channel.stream_id;
        const subscribe = !is_subscribed(channel_id);
        set_error(undefined);
        set_pending((current) => ({...current, [channel_id]: subscribe}));
        try {
            await (subscribe
                ? actions.subscribe_to_channel(channel_id)
                : actions.unsubscribe_from_channel(channel_id));
        } catch (request_error) {
            set_pending((current) => {
                const next = {...current};
                Reflect.deleteProperty(next, channel_id);
                return next;
            });
            set_error(
                subscribe
                    ? $t(
                          {defaultMessage: "Error subscribing: {error}"},
                          {error: error_text(request_error)},
                      )
                    : $t(
                          {defaultMessage: "Error unsubscribing: {error}"},
                          {error: error_text(request_error)},
                      ),
            );
        }
    }

    return {
        toggle,
        shows_subscribed: (channel_id) => pending()[channel_id] ?? is_subscribed(channel_id),
        is_pending: (channel_id) => pending()[channel_id] !== undefined,
        error,
    };
}
