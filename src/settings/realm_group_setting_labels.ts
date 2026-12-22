// The names of the organization's group settings, as the realm part of
// all_group_setting_labels in zulip/zulip's web/src/settings_config.ts
// (Apache-2.0), in the order the organization's settings show them.

import {$t} from "../i18n.ts";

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
    can_summarize_topics_group: () => $t({defaultMessage: "Who can use AI summaries"}),
    can_create_write_only_bots_group: () =>
        $t({defaultMessage: "Who can create bots that send messages into Zulip"}),
    can_create_bots_group: () => $t({defaultMessage: "Who can create any bot"}),
    can_add_custom_emoji_group: () => $t({defaultMessage: "Who can add custom emoji"}),
};
