// What the current user may do because of their role, as
// zulip/zulip's web/src/settings_data.ts and stream_data.ts
// (Apache-2.0). The server checks every change again.

import {
    ROLE_ADMINISTRATOR,
    ROLE_MEMBER,
    ROLE_MODERATOR,
    ROLE_OWNER,
    role_values,
} from "../user_roles.ts";

import type {GroupSettingType} from "./group_permission_settings.ts";
import {get_group_permission_setting_config} from "./group_permission_settings.ts";
import {plain_users} from "./plain_state.ts";
import type {AppState, ChannelInfo, GroupSettingValue, User} from "./types.ts";
import {get_user_ids_in_setting_group, is_user_in_setting_group} from "./user_groups.ts";

type UsersState = Pick<AppState, "users" | "current_user_id">;
export type GroupsState = UsersState & Pick<AppState, "user_groups" | "realm">;

export function current_user_role(state: UsersState): number {
    return state.users[state.current_user_id]?.role ?? ROLE_MEMBER;
}

export function is_organization_owner(state: UsersState): boolean {
    return current_user_role(state) === ROLE_OWNER;
}

// Owners count as administrators.
export function is_organization_admin(state: UsersState): boolean {
    return current_user_role(state) <= ROLE_ADMINISTRATOR;
}

// Owners and administrators count as moderators.
export function is_organization_moderator(state: UsersState): boolean {
    return current_user_role(state) <= ROLE_MODERATOR;
}

export function is_current_user_guest(state: UsersState): boolean {
    return state.users[state.current_user_id]?.is_guest === true;
}

// Whether the user is the organization's only active owner, who may
// not lose the role or be deactivated.
export function is_only_owner(state: UsersState, user_id: number): boolean {
    const user = state.users[user_id];
    if (user?.role !== ROLE_OWNER || user.is_bot) {
        return false;
    }
    return Object.values(plain_users(state)).every(
        (other) =>
            other.user_id === user_id ||
            other.role !== ROLE_OWNER ||
            !other.is_active ||
            other.is_bot,
    );
}

// Whether the current user may change the role of a user or bot. Only
// owners change that of an owner, as the web app's
// disable_user_role_dropdown_if_needed.
export function can_change_role(state: UsersState, user: Pick<User, "user_id" | "role">): boolean {
    return (
        is_organization_admin(state) &&
        (user.role !== ROLE_OWNER || is_organization_owner(state)) &&
        !is_only_owner(state, user.user_id)
    );
}

// The roles that the current user may give to someone who has this
// role, in the order of the web app's role menus.
export function assignable_roles(state: UsersState, role: number): number[] {
    return role_values.filter(
        (value) => value !== ROLE_OWNER || role === ROLE_OWNER || is_organization_owner(state),
    );
}

// Whether a user, the current one unless said, is among those a group
// setting allows. Settings that do not allow role:everyone never
// include guests.
export function user_has_permission_for_group_setting(
    setting_value: GroupSettingValue,
    setting_name: string,
    setting_type: GroupSettingType,
    state: GroupsState,
    user_id: number = state.current_user_id,
): boolean {
    const config = get_group_permission_setting_config(setting_name, setting_type, state);
    if (
        config?.allow_internet_group === true &&
        typeof setting_value === "number" &&
        state.user_groups[setting_value]?.name === "role:internet"
    ) {
        return true;
    }
    if (config?.allow_everyone_group !== true && state.users[user_id]?.is_guest === true) {
        return false;
    }
    return is_user_in_setting_group(setting_value, user_id, state);
}

export function can_administer_channel(
    state: GroupsState,
    channel: Pick<ChannelInfo, "can_administer_channel_group">,
): boolean {
    return (
        is_organization_admin(state) ||
        user_has_permission_for_group_setting(
            channel.can_administer_channel_group,
            "can_administer_channel_group",
            "stream",
            state,
        )
    );
}

// Everyone who may administer the channel, as can_administer_channel has
// it.
export function get_channel_administrator_ids(
    state: GroupsState,
    channel: Pick<ChannelInfo, "can_administer_channel_group">,
): Set<number> {
    const named_ids = get_user_ids_in_setting_group(channel.can_administer_channel_group, state);
    return new Set(
        Object.values(plain_users(state)).flatMap(({user_id, role, is_guest}) =>
            role <= ROLE_ADMINISTRATOR || (named_ids.has(user_id) && !is_guest) ? user_id : [],
        ),
    );
}

export function can_mention_many_users(state: GroupsState): boolean {
    return user_has_permission_for_group_setting(
        state.realm.realm_can_mention_many_users_group,
        "can_mention_many_users_group",
        "realm",
        state,
    );
}
