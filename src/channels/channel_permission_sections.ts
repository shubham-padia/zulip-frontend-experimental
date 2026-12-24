// The settings of who may do what in a channel, by section, for a
// channel's settings, the form for a new channel, and what a user
// group may do.

import {$t} from "../i18n.ts";

import type {ChannelGroupSettingName} from "./channel_settings_data.ts";

export type GroupSettingField = {
    name: ChannelGroupSettingName;
    label: () => string;
    // Under a heading such as "Who can do what".
    short_label: () => string;
    help_url?: string;
};

export type GroupSettingSection = {
    key: "subscription" | "messaging" | "moderation" | "administrative";
    title: () => string;
    fields: GroupSettingField[];
};

// The channel group settings, by section, in the order the web app
// lists them.
export function channel_permission_sections(): GroupSettingSection[] {
    return [
        {
            key: "subscription",
            title: () => $t({defaultMessage: "Subscription management"}),
            fields: [
                {
                    name: "can_subscribe_group",
                    short_label: () => $t({defaultMessage: "Subscribe"}),
                    label: () => $t({defaultMessage: "Who can subscribe to this channel"}),
                },
                {
                    name: "can_add_subscribers_group",
                    short_label: () => $t({defaultMessage: "Subscribe others"}),
                    label: () => $t({defaultMessage: "Who can subscribe anyone to this channel"}),
                },
                {
                    name: "can_remove_subscribers_group",
                    short_label: () => $t({defaultMessage: "Unsubscribe others"}),
                    label: () =>
                        $t({defaultMessage: "Who can unsubscribe anyone from this channel"}),
                },
            ],
        },
        {
            key: "messaging",
            title: () => $t({defaultMessage: "Messaging permissions"}),
            fields: [
                {
                    name: "can_send_message_group",
                    short_label: () => $t({defaultMessage: "Post messages"}),
                    label: () => $t({defaultMessage: "Who can post to this channel"}),
                    help_url: "/help/channel-posting-policy",
                },
                {
                    name: "can_create_topic_group",
                    short_label: () => $t({defaultMessage: "Start new topics"}),
                    label: () => $t({defaultMessage: "Who can start new topics"}),
                    help_url: "/help/configure-who-can-start-new-topics",
                },
            ],
        },
        {
            key: "moderation",
            title: () => $t({defaultMessage: "Moderation permissions"}),
            fields: [
                {
                    name: "can_move_messages_within_channel_group",
                    short_label: () => $t({defaultMessage: "Move messages inside the channel"}),
                    label: () => $t({defaultMessage: "Who can move messages inside this channel"}),
                },
                {
                    name: "can_move_messages_out_of_channel_group",
                    short_label: () => $t({defaultMessage: "Move messages to other channels"}),
                    label: () => $t({defaultMessage: "Who can move messages out of this channel"}),
                },
                {
                    name: "can_resolve_topics_group",
                    short_label: () => $t({defaultMessage: "Resolve topics"}),
                    label: () => $t({defaultMessage: "Who can resolve topics in this channel"}),
                },
                {
                    name: "can_delete_any_message_group",
                    short_label: () => $t({defaultMessage: "Delete any message"}),
                    label: () => $t({defaultMessage: "Who can delete any message in this channel"}),
                },
                {
                    name: "can_delete_own_message_group",
                    short_label: () => $t({defaultMessage: "Delete their own messages"}),
                    label: () =>
                        $t({defaultMessage: "Who can delete their own messages in this channel"}),
                },
            ],
        },
        {
            key: "administrative",
            title: () => $t({defaultMessage: "Administrative permissions"}),
            fields: [
                {
                    name: "can_administer_channel_group",
                    short_label: () => $t({defaultMessage: "Manage the channel"}),
                    label: () => $t({defaultMessage: "Who can administer this channel"}),
                    help_url: "/help/configure-who-can-administer-a-channel",
                },
            ],
        },
    ];
}
