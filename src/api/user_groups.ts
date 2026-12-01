// Requests about user groups, as zulip/zulip's web/src/
// user_group_create.ts and user_group_edit.ts (Apache-2.0) make them.
// The server's user_group events then update the store.

import * as z from "zod/mini";

import type {GroupSettingValue} from "../state/types.ts";

import type {Account, Params} from "./client.ts";
import {api_request} from "./client.ts";

// The group settings a group has, which the API names the same way
// when creating and updating it.
export type GroupPermissionSetting =
    | "can_manage_group"
    | "can_mention_group"
    | "can_add_members_group"
    | "can_remove_members_group"
    | "can_join_group"
    | "can_leave_group";

export type NewUserGroup = {
    name: string;
    description: string;
    members: number[];
    subgroups: number[];
    permissions: Partial<Record<GroupPermissionSetting, GroupSettingValue>>;
};

// See https://zulip.com/api/create-user-group.
export async function create_user_group(
    account: Account,
    group: NewUserGroup,
    signal?: AbortSignal,
): Promise<void> {
    await api_request({
        account,
        method: "POST",
        path: "/user_groups/create",
        params: {
            name: group.name,
            description: group.description,
            members: group.members,
            subgroups: group.subgroups,
            ...group.permissions,
        },
        schema: z.object({}),
        ...(signal !== undefined && {signal}),
    });
}

export type UserGroupChange = {
    name?: string;
    description?: string;
    deactivated?: false;
    // The new value of a setting, and the value it replaces, which
    // the server checks so that two edits do not overwrite each other.
    permission?: {
        setting: GroupPermissionSetting;
        new_value: GroupSettingValue;
        old_value: GroupSettingValue;
    };
};

// See https://zulip.com/api/update-user-group. Setting deactivated
// to false reactivates the group.
export async function update_user_group(
    account: Account,
    group_id: number,
    change: UserGroupChange,
    signal?: AbortSignal,
): Promise<void> {
    const params: Params = {
        name: change.name,
        description: change.description,
        deactivated: change.deactivated,
    };
    if (change.permission !== undefined) {
        params[change.permission.setting] = {
            new: change.permission.new_value,
            old: change.permission.old_value,
        };
    }
    await api_request({
        account,
        method: "PATCH",
        path: `/user_groups/${group_id}`,
        params,
        schema: z.object({}),
        ...(signal !== undefined && {signal}),
    });
}

export type MembershipChange = {add: number[]; delete: number[]};

// The group's direct members, by user id, or its direct subgroups,
// by group id. See https://zulip.com/api/update-user-group-members
// and https://zulip.com/api/update-user-group-subgroups.
export async function update_user_group_membership(
    account: Account,
    group_id: number,
    kind: "members" | "subgroups",
    change: MembershipChange,
    signal?: AbortSignal,
): Promise<void> {
    await api_request({
        account,
        method: "POST",
        path: `/user_groups/${group_id}/${kind}`,
        params: {
            ...(change.add.length > 0 && {add: change.add}),
            ...(change.delete.length > 0 && {delete: change.delete}),
        },
        schema: z.object({}),
        ...(signal !== undefined && {signal}),
    });
}

// See https://zulip.com/api/deactivate-user-group.
export async function deactivate_user_group(
    account: Account,
    group_id: number,
    signal?: AbortSignal,
): Promise<void> {
    await api_request({
        account,
        method: "POST",
        path: `/user_groups/${group_id}/deactivate`,
        schema: z.object({}),
        ...(signal !== undefined && {signal}),
    });
}
