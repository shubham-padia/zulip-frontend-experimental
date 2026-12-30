// The names of the organization's group settings, as the realm part of
// all_group_setting_labels in zulip/zulip's web/src/settings_config.ts
// (Apache-2.0), in the order the organization's settings show them.

import {$t} from "../i18n.ts";
import type {OtherHolders, PermissionSentence} from "../permission_rule/permission_rule.tsx";

import {do_administrators_always_have} from "./realm_settings_data.ts";

export const realm_group_setting_labels = {
    can_invite_users_group: () =>
        $t({defaultMessage: "Who can send email invitations to new users"}),
    create_multiuse_invite_group: () =>
        $t({defaultMessage: "Who can create reusable invitation links"}),
    can_create_public_channel_group: () => $t({defaultMessage: "Who can create public channels"}),
    can_create_web_public_channel_group: () =>
        $t({defaultMessage: "Who can create web-public channels"}),
    can_create_private_channel_group: () => $t({defaultMessage: "Who can create private channels"}),
    can_add_subscribers_group: () => $t({defaultMessage: "Who can subscribe others to channels"}),
    can_mention_many_users_group: () =>
        $t({defaultMessage: "Who can notify a large number of users with a wildcard mention"}),
    can_manage_all_groups: () => $t({defaultMessage: "Who can administer all user groups"}),
    can_create_groups: () => $t({defaultMessage: "Who can create user groups"}),
    direct_message_permission_group: () =>
        $t({defaultMessage: "Who can authorize a direct message conversation"}),
    direct_message_initiator_group: () =>
        $t({defaultMessage: "Who can start a direct message conversation"}),
    can_move_messages_between_topics_group: () =>
        $t({defaultMessage: "Who can edit topics in any channel"}),
    can_move_messages_between_channels_group: () =>
        $t({defaultMessage: "Who can move messages out of any channel"}),
    can_resolve_topics_group: () => $t({defaultMessage: "Who can resolve topics"}),
    can_delete_any_message_group: () => $t({defaultMessage: "Who can delete any message"}),
    can_delete_own_message_group: () =>
        $t({defaultMessage: "Who can delete their own messages everywhere"}),
    can_set_delete_message_policy_group: () =>
        $t({defaultMessage: "Who can allow users to delete messages in channels they administer"}),
    can_access_all_users_group: () =>
        $t({defaultMessage: "Who can view all other users in the organization"}),
    can_create_calls_group: () => $t({defaultMessage: "Who can create voice and video call links"}),
    can_summarize_topics_group: () => $t({defaultMessage: "Who can use AI summaries"}),
    can_create_write_only_bots_group: () =>
        $t({defaultMessage: "Who can create bots that send messages into Zulip"}),
    can_create_bots_group: () => $t({defaultMessage: "Who can create any bot"}),
    can_add_custom_emoji_group: () => $t({defaultMessage: "Who can add custom emoji"}),
};

// The same settings as rules. Languages without a translation of these
// show the names above.
export const realm_group_setting_sentences: Record<
    keyof typeof realm_group_setting_labels,
    PermissionSentence
> = {
    can_invite_users_group: {
        defaultMessage: "{who} can send email invitations to new users.",
    },
    create_multiuse_invite_group: {defaultMessage: "{who} can create reusable invitation links."},
    can_create_public_channel_group: {defaultMessage: "{who} can create public channels."},
    can_create_web_public_channel_group: {
        defaultMessage: "{who} can create web-public channels.",
    },
    can_create_private_channel_group: {defaultMessage: "{who} can create private channels."},
    can_add_subscribers_group: {defaultMessage: "{who} can subscribe others to channels."},
    can_mention_many_users_group: {
        defaultMessage: "{who} can notify a large number of users with a wildcard mention.",
    },
    can_manage_all_groups: {defaultMessage: "{who} can administer all user groups."},
    can_create_groups: {defaultMessage: "{who} can create user groups."},
    direct_message_permission_group: {
        defaultMessage: "{who} can authorize a direct message conversation.",
    },
    direct_message_initiator_group: {
        defaultMessage: "{who} can start a direct message conversation.",
    },
    can_move_messages_between_topics_group: {
        defaultMessage: "{who} can edit topics in any channel.",
    },
    can_move_messages_between_channels_group: {
        defaultMessage: "{who} can move messages out of any channel.",
    },
    can_resolve_topics_group: {defaultMessage: "{who} can resolve topics."},
    can_delete_any_message_group: {defaultMessage: "{who} can delete any message."},
    can_delete_own_message_group: {
        defaultMessage: "{who} can delete their own messages everywhere.",
    },
    can_set_delete_message_policy_group: {
        defaultMessage: "{who} can allow users to delete messages in channels they administer.",
    },
    can_access_all_users_group: {
        defaultMessage: "{who} can view all other users in the organization.",
    },
    can_create_calls_group: {defaultMessage: "{who} can create voice and video call links."},
    can_summarize_topics_group: {defaultMessage: "{who} can use AI summaries."},
    can_create_write_only_bots_group: {
        defaultMessage: "{who} can create bots that send messages into Zulip.",
    },
    can_create_bots_group: {defaultMessage: "{who} can create any bot."},
    can_add_custom_emoji_group: {defaultMessage: "{who} can add custom emoji."},
};

// The settings by the part of the organization they are about, as
// realm_group_permission_settings there.
export const realm_group_setting_sections: {title: () => string; settings: string[]}[] = [
    {
        title: () => $t({defaultMessage: "Joining the organization"}),
        settings: ["can_invite_users_group", "create_multiuse_invite_group"],
    },
    {
        title: () => $t({defaultMessage: "Channel permissions"}),
        settings: [
            "can_create_public_channel_group",
            "can_create_web_public_channel_group",
            "can_create_private_channel_group",
            "can_add_subscribers_group",
            "can_mention_many_users_group",
            "can_set_topics_policy_group",
        ],
    },
    {
        title: () => $t({defaultMessage: "Group permissions"}),
        settings: ["can_manage_all_groups", "can_create_groups"],
    },
    {
        title: () => $t({defaultMessage: "Direct message permissions"}),
        settings: ["direct_message_permission_group", "direct_message_initiator_group"],
    },
    {
        title: () => $t({defaultMessage: "Moving messages"}),
        settings: [
            "can_move_messages_between_topics_group",
            "can_move_messages_between_channels_group",
            "can_resolve_topics_group",
        ],
    },
    {
        title: () => $t({defaultMessage: "Message deletion"}),
        settings: [
            "can_delete_any_message_group",
            "can_delete_own_message_group",
            "can_set_delete_message_policy_group",
        ],
    },
    {
        title: () => $t({defaultMessage: "Guests"}),
        settings: ["can_access_all_users_group"],
    },
    {
        title: () => $t({defaultMessage: "Call settings"}),
        settings: ["can_create_calls_group"],
    },
    {
        title: () => $t({defaultMessage: "Other permissions"}),
        settings: [
            "can_summarize_topics_group",
            "can_create_write_only_bots_group",
            "can_create_bots_group",
            "can_add_custom_emoji_group",
        ],
    },
    {
        title: () => $t({defaultMessage: "Billing"}),
        settings: ["can_manage_billing_group"],
    },
];

// Who has a permission through another setting or their role.
export function other_holders(setting_name: string): OtherHolders | undefined {
    if (do_administrators_always_have(setting_name)) {
        return {
            only: $t({defaultMessage: "Administrators"}),
            also: $t({defaultMessage: "Also administrators"}),
        };
    }
    switch (setting_name) {
        case "can_move_messages_between_topics_group":
        case "can_move_messages_between_channels_group":
            return {
                only: $t({defaultMessage: "Only administrators and those a channel allows"}),
                also: $t({defaultMessage: "Also administrators and those a channel allows"}),
            };
        case "can_resolve_topics_group":
        case "can_delete_any_message_group":
            return {
                only: $t({defaultMessage: "Only those a channel allows"}),
                also: $t({defaultMessage: "Also those a channel allows"}),
            };
        case "can_delete_own_message_group":
            return {
                only: $t({defaultMessage: "Only those who can delete any message"}),
                also: $t({defaultMessage: "Also those who can delete any message"}),
            };
        case "can_create_write_only_bots_group":
            return {
                only: $t({defaultMessage: "Only those who can create any bot"}),
                also: $t({defaultMessage: "Also those who can create any bot"}),
            };
    }
    return undefined;
}
