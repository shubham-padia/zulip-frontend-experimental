import {createEffect} from "solid-js";

import {narrow_to_hash} from "../narrow_url.ts";
import {set_created_channel_id} from "../onboarding/first_channel.ts";
import {use_app} from "../state/app_context.ts";
import {make_narrow_url_context} from "../state/narrow_url_context.ts";

import {find_by_name} from "./channel_name_conflict.tsx";
import {channel_settings_hash} from "./channels_route.ts";
import {set_unsubscribed_created_channel_id} from "./created_channel.ts";

// Goes to the new channel, or for a user who is not among its
// subscribers, to its settings, as the web app. For a subscriber,
// the channel may come just before their subscription to it.
export function open_channel_once_created(options: {
    // Of the channel being created, if any.
    name: () => string | undefined;
    is_subscriber: () => boolean;
}): void {
    const {state} = use_app();
    createEffect(
        () => {
            const created = options.name();
            if (created === undefined) {
                return undefined;
            }
            const is_subscriber = options.is_subscriber();
            const channel = find_by_name(
                Object.values(is_subscriber ? state.channels : state.unsubscribed_channels),
                created,
            );
            return channel === undefined
                ? undefined
                : {
                      channel_id: channel.stream_id,
                      is_subscriber,
                      hash: is_subscriber
                          ? narrow_to_hash(
                                {kind: "channel", channel_id: channel.stream_id},
                                make_narrow_url_context(state),
                            )
                          : channel_settings_hash(channel, "general"),
                  };
        },
        (created) => {
            if (created === undefined) {
                return;
            }
            window.location.hash = created.hash;
            if (created.is_subscriber) {
                set_created_channel_id(created.channel_id);
            } else {
                set_unsubscribed_created_channel_id(created.channel_id);
            }
        },
    );
}
