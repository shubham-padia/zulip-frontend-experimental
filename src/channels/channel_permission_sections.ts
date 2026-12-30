// The settings of who may do what in a channel, by section, for a
// channel's settings, the form for a new channel, and what a user
// group may do.

import {$t} from "../i18n.ts";
import type {OtherHolders, PermissionSentence} from "../permission_rule/permission_rule.tsx";

import type {ChannelPrivacy} from "./channel_permissions.ts";
import type {ChannelGroupSettingName} from "./channel_settings_data.ts";

export type GroupSettingField = {
    name: ChannelGroupSettingName;
    label: () => string;
    sentence: PermissionSentence;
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
                    sentence: {defaultMessage: "{who} can subscribe to this channel."},
                    label: () => $t({defaultMessage: "Who can subscribe to this channel"}),
                },
                {
                    name: "can_add_subscribers_group",
                    sentence: {defaultMessage: "{who} can subscribe anyone to this channel."},
                    label: () => $t({defaultMessage: "Who can subscribe anyone to this channel"}),
                },
                {
                    name: "can_remove_subscribers_group",
                    sentence: {defaultMessage: "{who} can unsubscribe anyone from this channel."},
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
                    sentence: {defaultMessage: "{who} can post to this channel."},
                    label: () => $t({defaultMessage: "Who can post to this channel"}),
                    help_url: "/help/channel-posting-policy",
                },
                {
                    name: "can_create_topic_group",
                    sentence: {defaultMessage: "{who} can start new topics."},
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
                    sentence: {defaultMessage: "{who} can move messages inside this channel."},
                    label: () => $t({defaultMessage: "Who can move messages inside this channel"}),
                },
                {
                    name: "can_move_messages_out_of_channel_group",
                    sentence: {defaultMessage: "{who} can move messages out of this channel."},
                    label: () => $t({defaultMessage: "Who can move messages out of this channel"}),
                },
                {
                    name: "can_resolve_topics_group",
                    sentence: {defaultMessage: "{who} can resolve topics in this channel."},
                    label: () => $t({defaultMessage: "Who can resolve topics in this channel"}),
                },
                {
                    name: "can_delete_any_message_group",
                    sentence: {defaultMessage: "{who} can delete any message in this channel."},
                    label: () => $t({defaultMessage: "Who can delete any message in this channel"}),
                },
                {
                    name: "can_delete_own_message_group",
                    sentence: {
                        defaultMessage: "{who} can delete their own messages in this channel.",
                    },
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
                    sentence: {defaultMessage: "{who} can administer this channel."},
                    label: () => $t({defaultMessage: "Who can administer this channel"}),
                    help_url: "/help/configure-who-can-administer-a-channel",
                },
            ],
        },
    ];
}

function other_subscribers(privacy: ChannelPrivacy): OtherHolders {
    switch (privacy) {
        case "private":
            return {
                only: $t({defaultMessage: "Only those who can subscribe anyone"}),
                also: $t({defaultMessage: "Also those who can subscribe anyone"}),
            };
        case "public":
            return {
                only: $t({defaultMessage: "Only those who are not guests"}),
                also: $t({
                    defaultMessage: "Everyone except guests can subscribe to a public channel",
                }),
            };
        case "web_public":
            break;
    }
    return {
        only: $t({defaultMessage: "Everyone"}),
        also: $t({
            defaultMessage: "Everyone can subscribe to a web-public channel",
        }),
    };
}

// Who has a permission through another setting or their role, as
// person_may has it.
export function other_holders_in_channel(
    name: ChannelGroupSettingName,
    privacy: ChannelPrivacy,
): OtherHolders | undefined {
    switch (name) {
        case "can_subscribe_group":
            return other_subscribers(privacy);
        case "can_remove_subscribers_group":
            return {
                only: $t({defaultMessage: "Only those who can administer this channel"}),
                also: $t({defaultMessage: "Also those who can administer this channel"}),
            };
        case "can_administer_channel_group":
            return {
                only: $t({defaultMessage: "Only organization administrators"}),
                also: $t({defaultMessage: "Also organization administrators"}),
            };
        case "can_add_subscribers_group":
        case "can_move_messages_within_channel_group":
        case "can_move_messages_out_of_channel_group":
            return {
                only: $t({
                    defaultMessage: "Only channel administrators and those the organization allows",
                }),
                also: $t({
                    defaultMessage: "Also channel administrators and those the organization allows",
                }),
            };
        case "can_resolve_topics_group":
        case "can_delete_any_message_group":
            return {
                only: $t({defaultMessage: "Only those the organization allows"}),
                also: $t({defaultMessage: "Also those the organization allows"}),
            };
        case "can_delete_own_message_group":
            return {
                only: $t({
                    defaultMessage:
                        "Only those who can delete any message and those the organization allows",
                }),
                also: $t({
                    defaultMessage:
                        "Also those who can delete any message and those the organization allows",
                }),
            };
        case "can_send_message_group":
        case "can_create_topic_group":
            break;
    }
    return undefined;
}
