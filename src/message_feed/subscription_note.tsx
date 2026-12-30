// Notes in a channel's feed that the user subscribed or
// unsubscribed, as in zulip/zulip's bookend.hbs and
// single_message.hbs (Apache-2.0).

import type {JSX} from "@solidjs/web";

import {channels_settings_edit_url} from "../channels/channels_route.ts";
import {$t, $t_parts} from "../i18n.ts";
import {ChannelIcon} from "../icons.tsx";
import type {ChannelInfo} from "../state/types.ts";

import type {SubscriptionChange} from "./message_groups.ts";
import "./subscription_note.css";
import "../controls/text_link.css";

export function ChannelName(props: {channel: ChannelInfo}): JSX.Element {
    return (
        <span class="subscription-note-channel">
            <ChannelIcon class="subscription-note-channel-icon" channel={props.channel} />
            {props.channel.name}
        </span>
    );
}

// The words of the note alone, for a divider between two messages.
export function SubscriptionChangeText(props: {
    change: SubscriptionChange;
    channel: ChannelInfo;
}): JSX.Element {
    const name = {"z-stream-name": (): JSX.Element => <ChannelName channel={props.channel} />};
    return (
        <>
            {props.change === "subscribed"
                ? $t_parts<JSX.Element>(
                      {defaultMessage: "You subscribed to <z-stream-name></z-stream-name>."},
                      name,
                  )
                : $t_parts<JSX.Element>(
                      {defaultMessage: "You unsubscribed from <z-stream-name></z-stream-name>."},
                      name,
                  )}
        </>
    );
}

// The note on a line of its own, with a link to the channel's
// settings.
export function SubscriptionNote(props: {
    change: SubscriptionChange;
    channel: ChannelInfo;
}): JSX.Element {
    return (
        <p class="subscription-note">
            <SubscriptionChangeText change={props.change} channel={props.channel} />{" "}
            <a
                class="text-link text-link-alone"
                href={channels_settings_edit_url(
                    props.channel,
                    props.change === "subscribed" ? "personal" : "general",
                )}
            >
                {props.change === "subscribed"
                    ? $t({defaultMessage: "Manage channel settings"})
                    : $t({defaultMessage: "View in channel settings"})}
            </a>
        </p>
    );
}
