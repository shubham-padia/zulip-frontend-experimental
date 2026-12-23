// What the current user may do because of their role, as
// zulip/zulip's web/src/settings_data.ts and stream_data.ts
// (Apache-2.0). The server checks every change again.

import {ROLE_ADMINISTRATOR, ROLE_MEMBER, ROLE_MODERATOR, ROLE_OWNER} from "../user_roles.ts";

import {plain_users} from "./plain_state.ts";
import type {AppState, ChannelInfo, GroupSettingValue} from "./types.ts";
import {is_user_in_setting_group} from "./user_groups.ts";

type UsersState = Pick<AppState, "users" | "current_user_id">;
export type GroupsState = UsersState & Pick<AppState, "user_groups">;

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

// As user_has_permission_for_group_setting. Settings that do not
// allow role:everyone never include guests.
export function has_group_permission(
    state: GroupsState,
    setting_value: GroupSettingValue,
    allow_everyone_group = false,
): boolean {
    if (!allow_everyone_group && is_current_user_guest(state)) {
        return false;
    }
    return is_user_in_setting_group(setting_value, state.current_user_id, state);
}

export function can_administer_channel(
    state: GroupsState,
    channel: Pick<ChannelInfo, "can_administer_channel_group">,
): boolean {
    return (
        is_organization_admin(state) ||
        has_group_permission(state, channel.can_administer_channel_group)
    );
}

export function can_mention_many_users(state: GroupsState & Pick<AppState, "realm">): boolean {
    return is_user_in_setting_group(
        state.realm.realm_can_mention_many_users_group,
        state.current_user_id,
        state,
    );
}
