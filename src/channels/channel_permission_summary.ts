// Who may do what in a channel, in a few words for each.

import {$t, intl} from "../i18n.ts";
import {get_group_setting_members} from "../state/group_setting_value.ts";
import type {AppState, ChannelInfo, GroupSettingValue} from "../state/types.ts";
import {get_display_group_name} from "../state/user_groups.ts";

import {channel_create_topic_feature_level, channel_privacy} from "./channel_settings_data.ts";

type SummaryState = Pick<AppState, "users" | "user_groups" | "realm">;

// Each role includes the ones after it.
const roles = [
    "role:internet",
    "role:everyone",
    "role:members",
    "role:fullmembers",
    "role:moderators",
    "role:administrators",
    "role:owners",
];

// Names the users and groups of the settings together. Of the roles,
// only the one that includes the others.
export function permission_holder_names(
    state: SummaryState,
    values: readonly GroupSettingValue[],
    always: readonly string[] = [],
): string {
    const members = values.map((value) => get_group_setting_members(value, state));
    const group_names = new Set([
        ...always,
        ...members.flatMap(({group_ids}) =>
            group_ids.map((group_id) => state.user_groups[group_id]?.name ?? ""),
        ),
    ]);
    const role = roles.find((name) => group_names.has(name));
    const names = new Set(
        [
            ...(role === undefined ? [] : [role]),
            ...[...group_names].filter((name) => name !== "" && !roles.includes(name)),
        ].map((name) => get_display_group_name(name)),
    );
    for (const {user_ids} of members) {
        for (const user_id of user_ids) {
            names.add(state.users[user_id]?.full_name ?? $t({defaultMessage: "Unknown user"}));
        }
    }
    return names.size === 0 ? $t({defaultMessage: "Nobody"}) : intl.formatList(names);
}

function readers_text(channel: ChannelInfo): string {
    switch (channel_privacy(channel)) {
        case "web_public":
            return $t({defaultMessage: "Everyone on the internet"});
        case "public":
            return $t({defaultMessage: "Members, and guests who are subscribed"});
    }
    return $t({defaultMessage: "Subscribers"});
}

export type PermissionSummary = {
    key: "read" | "subscribe" | "post" | "start_topics" | "manage";
    label: string;
    holders: string;
};

export function channel_permission_summary(
    state: SummaryState,
    channel: ChannelInfo,
): PermissionSummary[] {
    return [
        {
            key: "read",
            label: $t({defaultMessage: "Read"}),
            holders: readers_text(channel),
        },
        {
            key: "subscribe",
            label: $t({defaultMessage: "Subscribe"}),
            // Members need no permission for a public channel.
            holders: permission_holder_names(
                state,
                [channel.can_subscribe_group, channel.can_add_subscribers_group],
                channel.invite_only ? [] : ["role:members"],
            ),
        },
        {
            key: "post",
            label: $t({defaultMessage: "Post"}),
            holders: permission_holder_names(state, [channel.can_send_message_group]),
        },
        // Before, whoever could post could start topics.
        ...(state.realm.zulip_feature_level < channel_create_topic_feature_level
            ? []
            : [
                  {
                      key: "start_topics" as const,
                      label: $t({defaultMessage: "Start topics"}),
                      holders: permission_holder_names(state, [channel.can_create_topic_group]),
                  },
              ]),
        {
            key: "manage",
            label: $t({defaultMessage: "Manage the channel"}),
            holders: permission_holder_names(
                state,
                [channel.can_administer_channel_group],
                ["role:administrators"],
            ),
        },
    ];
}
