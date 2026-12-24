// What the list of the Channels overlay shows. The overlay keeps it
// while a channel is open or created, so that coming back shows the
// same channels.

import type {Accessor} from "solid-js";
import {createSignal} from "solid-js";

import {use_app} from "../state/app_context.ts";
import {is_subscribed} from "../state/channel_info.ts";
import type {ChannelInfo} from "../state/types.ts";

import type {ChannelSort, ShownList} from "./browse_channels.ts";
import {next_shown_list} from "./browse_channels.ts";
import {would_lose_access} from "./channel_permissions.ts";
import type {ChannelListFilters} from "./channels_list_filters.ts";
import {create_channel_list_filters} from "./channels_list_filters.ts";
import type {ChannelsRoute, ChannelsTab} from "./channels_route.ts";
import type {SubscriptionToggles} from "./subscription_toggles.ts";
import {create_subscription_toggles} from "./subscription_toggles.ts";

export type ChannelListState = {
    tab: () => ChannelsTab;
    // Shows another tab's channels beside the open channel.
    set_tab: (tab: ChannelsTab) => void;
    // Channels to list on any tab.
    kept_ids: () => ReadonlySet<number>;
    text: Accessor<string>;
    set_text: (text: string) => void;
    sort: Accessor<ChannelSort>;
    set_sort: (sort: ChannelSort) => void;
    filters: ChannelListFilters;
    subscriptions: SubscriptionToggles;
    toggle_subscription: (channel: ChannelInfo) => void;
    // The channel to ask about before unsubscribing from it.
    confirming_unsubscribe: Accessor<ChannelInfo | undefined>;
    set_confirming_unsubscribe: (channel: ChannelInfo | undefined) => void;
};

export function create_channel_list_state(route: Accessor<ChannelsRoute>): ChannelListState {
    const {state} = use_app();
    const [list, set_list] = createSignal((previous?: ShownList) =>
        next_shown_list(state, route(), previous),
    );
    const [text, set_text] = createSignal("");
    // As the web app, the list opens sorted by name.
    const [sort, set_sort] = createSignal<ChannelSort>("name");
    const filters = create_channel_list_filters(() => {
        const current = route();
        return current.kind === "channel" ? current.channel_id : undefined;
    });
    const subscriptions = create_subscription_toggles();
    const [confirming_unsubscribe, set_confirming_unsubscribe] = createSignal<ChannelInfo>();
    return {
        tab: () => list().tab,
        set_tab(tab) {
            set_list((current) => ({...current, tab, kept_ids: new Set()}));
        },
        kept_ids: () => list().kept_ids,
        text,
        set_text,
        sort,
        set_sort,
        filters,
        subscriptions,
        toggle_subscription(channel) {
            if (is_subscribed(state, channel.stream_id) && would_lose_access(state, channel)) {
                set_confirming_unsubscribe(channel);
                return;
            }
            void subscriptions.toggle(channel);
        },
        confirming_unsubscribe,
        set_confirming_unsubscribe,
    };
}
