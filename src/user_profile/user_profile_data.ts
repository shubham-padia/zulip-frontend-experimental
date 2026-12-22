// What the user profile shows and who may change what in it, as
// zulip/zulip's web/src/user_profile.ts, people.ts, stream_data.ts
// and settings_data.ts (Apache-2.0) decide. The server checks every
// change again.

import {
    can_subscribe_others,
    can_unsubscribe_others,
    has_content_access,
    has_metadata_access,
} from "../channels/channel_permissions.ts";
import {
    can_add_members_to_user_group,
    can_leave_user_group,
    can_manage_user_group,
} from "../groups/group_permissions.ts";
import {$t, intl} from "../i18n.ts";
import {get_channel_info} from "../state/channel_info.ts";
import {is_organization_admin} from "../state/permissions.ts";
import type {AppState, ChannelInfo, User, UserGroup} from "../state/types.ts";
import {is_user_in_group} from "../state/user_groups.ts";
import {role_name} from "../user_roles.ts";

type ProfileState = Pick<
    AppState,
    | "realm"
    | "settings_data"
    | "current_user_id"
    | "users"
    | "user_groups"
    | "channels"
    | "unsubscribed_channels"
    | "user_subscriptions"
>;

// As people.can_admin_user: the user themselves, or the owner of
// a bot.
export function can_admin_user(state: ProfileState, user: User): boolean {
    return (
        user.user_id === state.current_user_id ||
        (user.is_bot && user.bot_owner_id === state.current_user_id)
    );
}

// The role line of the profile, such as "Moderator" or "Bot
// (member)", as user_profile_modal.hbs.
export function profile_role_text(user: User): string {
    if (!user.is_bot) {
        return role_name(user.role);
    }
    if (user.is_system_bot) {
        return $t({defaultMessage: "System bot"});
    }
    return $t({defaultMessage: "Bot ({role})"}, {role: role_name(user.role).toLocaleLowerCase()});
}

// As settings_config.bot_type_values.
export function bot_type_text(bot_type: number | null): string | undefined {
    switch (bot_type) {
        case 1:
            return $t({defaultMessage: "Generic bot"});
        case 2:
            return $t({defaultMessage: "Incoming webhook"});
        case 3:
            return $t({defaultMessage: "Outgoing webhook"});
        case 4:
            return $t({defaultMessage: "Embedded bot"});
        default:
            return undefined;
    }
}

// The join or creation date, such as "Jan 31, 2026".
export function date_joined_text(user: User): string | undefined {
    const date = new Date(user.date_joined);
    if (user.date_joined === "" || Number.isNaN(date.getTime())) {
        return undefined;
    }
    return intl.formatDate(date, {year: "numeric", month: "short", day: "numeric"});
}

// What reactivating the user does, as the web app's
// confirm_reactivation asks it.
export function reactivation_text(state: Pick<AppState, "users">, user: User): string {
    const owner = user.bot_owner_id === null ? undefined : state.users[user.bot_owner_id];
    if (user.is_bot && owner !== undefined && !owner.is_active) {
        return $t(
            {
                defaultMessage:
                    "Because the original owner of this bot {owner_name} is deactivated, you will become the owner for this bot.",
            },
            {owner_name: owner.full_name},
        );
    }
    return user.is_bot
        ? $t({defaultMessage: "Are you sure you want to reactivate this bot?"})
        : $t(
              {
                  defaultMessage:
                      "{username} will have the same role, channel subscriptions, user group memberships, and other settings and permissions as they did prior to deactivation.",
              },
              {username: user.full_name},
          );
}

// Whether the profile has a tab to manage the user, as
// user_profile.show_user_profile: administrators manage every user,
// and bot owners their bots. System bots are not managed.
export function can_manage_profile(state: ProfileState, user: User): boolean {
    return (
        (is_organization_admin(state) || (user.is_bot && can_admin_user(state, user))) &&
        !user.is_system_bot
    );
}

export function manage_tab_label(state: ProfileState, user: User): string {
    if (user.is_bot) {
        return $t({defaultMessage: "Manage bot"});
    }
    if (user.user_id === state.current_user_id) {
        return $t({defaultMessage: "Edit profile"});
    }
    return $t({defaultMessage: "Manage user"});
}

function compare_by_name(a: {name: string}, b: {name: string}): number {
    return a.name.localeCompare(b.name);
}

export type UserChannels =
    {status: "loading" | "failed"} | {status: "loaded"; channels: ChannelInfo[]};

// The channels the user is subscribed to, by name. The current
// user's are the store's; others' must be fetched.
export function user_channels(state: ProfileState, user_id: number): UserChannels {
    if (user_id === state.current_user_id) {
        return {
            status: "loaded",
            channels: Object.values(state.channels).toSorted(compare_by_name),
        };
    }
    const subscriptions = state.user_subscriptions[user_id];
    if (subscriptions === undefined || subscriptions.status === "loading") {
        return {status: "loading"};
    }
    if (subscriptions.status === "failed") {
        return {status: "failed"};
    }
    const channels: ChannelInfo[] = [];
    for (const [channel_id, is_subscribed] of Object.entries(subscriptions.subscribed)) {
        const channel = is_subscribed ? get_channel_info(state, Number(channel_id)) : undefined;
        if (channel !== undefined) {
            channels.push(channel);
        }
    }
    return {status: "loaded", channels: channels.toSorted(compare_by_name)};
}

// As user_profile.format_user_stream_list_item_html, from
// stream_data.can_unsubscribe_others.
export function can_unsubscribe_user(
    state: ProfileState,
    user: User,
    channel: ChannelInfo,
): boolean {
    return can_admin_user(state, user) || can_unsubscribe_others(state, channel);
}

// As stream_data.can_subscribe_user, from can_subscribe_others.
function can_subscribe_user(state: ProfileState, user: User, channel: ChannelInfo): boolean {
    if (user.user_id === state.current_user_id) {
        return has_content_access(state, channel);
    }
    return can_subscribe_others(state, channel);
}

// The channels the profile offers to subscribe the user to, or none
// where the web app hides its subscribe widget: only administrators,
// the user themselves and bot owners get it, and not for system
// bots or deactivated users.
export function channels_to_subscribe(state: ProfileState, user: User): ChannelInfo[] {
    const subscribed = user_channels(state, user.user_id);
    if (
        subscribed.status !== "loaded" ||
        !(can_admin_user(state, user) || is_organization_admin(state)) ||
        user.is_system_bot ||
        !user.is_active
    ) {
        return [];
    }
    const subscribed_ids = new Set(subscribed.channels.map((channel) => channel.stream_id));
    return [...Object.values(state.channels), ...Object.values(state.unsubscribed_channels)]
        .filter(
            (channel) =>
                !subscribed_ids.has(channel.stream_id) &&
                has_metadata_access(state, channel) &&
                can_subscribe_user(state, user, channel),
        )
        .toSorted(compare_by_name);
}

export type UserGroupRow = {
    group: UserGroup;
    is_direct_member: boolean;
    // For a member through subgroups only, those subgroups' names.
    via_subgroups: string[];
    can_remove: boolean;
};

// As user_groups.get_user_groups_of_user and
// user_profile.format_user_group_list_item_html: the organization's
// groups the user is in, directly or through a subgroup. System
// groups and deactivated groups are left out.
export function user_group_rows(state: ProfileState, user: User): UserGroupRow[] {
    const is_me = user.user_id === state.current_user_id;
    return Object.values(state.user_groups)
        .filter(
            (group) =>
                !group.is_system_group &&
                !group.deactivated &&
                is_user_in_group(group.id, user.user_id, state),
        )
        .toSorted(compare_by_name)
        .map((group) => {
            const is_direct_member = group.members.includes(user.user_id);
            const via_subgroups = is_direct_member
                ? []
                : group.direct_subgroup_ids
                      .flatMap((id) => {
                          const subgroup = state.user_groups[id];
                          return subgroup !== undefined && is_user_in_group(id, user.user_id, state)
                              ? subgroup.name
                              : [];
                      })
                      .toSorted((a, b) => a.localeCompare(b));
            return {
                group,
                is_direct_member,
                via_subgroups,
                can_remove:
                    can_manage_user_group(state, group) ||
                    (is_me && can_leave_user_group(state, group)),
            };
        });
}

// The groups the profile offers to add the user to: those the
// current user may add members to, that the user is not a direct
// member of. None for deactivated users.
export function groups_to_join(state: ProfileState, user: User): UserGroup[] {
    if (!user.is_active) {
        return [];
    }
    return Object.values(state.user_groups)
        .filter(
            (group) =>
                !group.is_system_group &&
                !group.deactivated &&
                !group.members.includes(user.user_id) &&
                can_add_members_to_user_group(state, group),
        )
        .toSorted(compare_by_name);
}
