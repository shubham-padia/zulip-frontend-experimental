// The permissions a group has, as zulip/zulip's web/src/
// group_permission_settings.ts (Apache-2.0) finds them: the settings
// of the organization, of channels and of other groups that name the
// group, or a group that contains it.

import * as z from "zod/mini";

import {group_setting_value_schema} from "../api/register.ts";
import type {GroupPermissionSetting} from "../api/user_groups.ts";
import {
    can_change_permissions_requiring_content_access,
    can_change_permissions_requiring_metadata_access,
} from "../channels/channel_permissions.ts";
import {channel_permission_sections} from "../channels/create_channel_permissions.tsx";
import {$t} from "../i18n.ts";
import {
    realm_group_setting_labels,
    realm_group_setting_sections,
} from "../settings/realm_group_setting_labels.ts";
import {read_setting} from "../settings/settings_data.ts";
import {is_organization_admin, is_organization_owner} from "../settings/settings_permissions.ts";
import type {AppState, ChannelInfo, GroupSettingValue, UserGroup} from "../state/types.ts";

import {get_recursive_subgroup_ids, get_system_group, get_tab_groups} from "./browse_groups.ts";
import {can_manage_user_group, group_permission_settings} from "./group_permissions.ts";

// Why a permission cannot be taken from the group.
export type KeptPermissionReason =
    // The group has it as a subgroup of this group.
    | {type: "inherited"; supergroup: UserGroup}
    | {type: "not_allowed"}
    // Nobody else has it, and the server wants somebody to.
    | {type: "sole_holder"};

export type AssignedPermission<Setting extends string = string> = {
    setting: Setting;
    label: string;
    value: GroupSettingValue;
    // Undefined when the user can take the permission away.
    kept_because: KeptPermissionReason | undefined;
};

type AssignableSetting<Setting extends string> = {
    setting: Setting;
    label: string;
    value: GroupSettingValue | undefined;
    can_edit: boolean;
};

// The value of a setting once the group no longer has it, as the web
// app's get_request_data_for_removing_group_permission.
export function value_without_group(
    state: Pick<AppState, "current_user_id" | "user_groups">,
    value: GroupSettingValue,
    group: UserGroup,
): GroupSettingValue {
    const rest =
        typeof value === "number"
            ? {direct_members: [], direct_subgroups: []}
            : {
                  direct_members: value.direct_members,
                  direct_subgroups: value.direct_subgroups.filter((id) => id !== group.id),
              };
    return rest.direct_members.length + rest.direct_subgroups.length > 0
        ? rest
        : (get_system_group(state, "role:nobody")?.id ?? rest);
}

const allows_nobody_schema = z.record(
    z.string(),
    z.record(z.string(), z.object({allow_nobody_group: z.boolean()})),
);

function allows_nobody(
    state: AppState,
    setting_type: "realm" | "stream" | "group",
    setting: string,
): boolean {
    return (
        read_setting(
            state.settings_data,
            "server_supported_permission_settings",
            allows_nobody_schema,
        )?.[setting_type]?.[setting]?.allow_nobody_group ?? true
    );
}

// The group that contains this one and is given the permission.
function find_supergroup(
    state: AppState,
    value: GroupSettingValue,
    group: UserGroup,
): UserGroup | undefined {
    const assigned_ids = typeof value === "number" ? [value] : value.direct_subgroups;
    return assigned_ids
        .map((group_id) => state.user_groups[group_id])
        .find(
            (assigned) =>
                assigned !== undefined && get_recursive_subgroup_ids(state, assigned).has(group.id),
        );
}

// The settings that give the group a permission.
function assigned_permissions<Setting extends string>(
    state: AppState,
    group: UserGroup,
    setting_type: "realm" | "stream" | "group",
    settings: AssignableSetting<Setting>[],
): AssignedPermission<Setting>[] {
    return settings.flatMap(
        ({setting, label, value, can_edit}): AssignedPermission<Setting> | [] => {
            if (value === undefined) {
                return [];
            }
            const permission = {setting, label, value};
            if (
                value !== group.id &&
                !(typeof value === "object" && value.direct_subgroups.includes(group.id))
            ) {
                const supergroup = find_supergroup(state, value, group);
                return supergroup === undefined
                    ? []
                    : {...permission, kept_because: {type: "inherited", supergroup}};
            }
            if (!can_edit) {
                return {...permission, kept_because: {type: "not_allowed"}};
            }
            const is_sole_holder = typeof value_without_group(state, value, group) === "number";
            return {
                ...permission,
                kept_because:
                    is_sole_holder && !allows_nobody(state, setting_type, setting)
                        ? {type: "sole_holder"}
                        : undefined,
            };
        },
    );
}

function realm_setting_labels(state: AppState): Record<string, string> {
    return {
        ...Object.fromEntries(
            Object.entries(realm_group_setting_labels).map(([name, label]) => [name, label()]),
        ),
        can_set_topics_policy_group: $t(
            {
                defaultMessage:
                    "Who can configure the per-channel <i>{empty_topic_name}</i> topic configuration <i>(also requires being a channel administrator)</i>",
            },
            {
                empty_topic_name: state.realm.realm_empty_topic_display_name,
                i: (chunks: string[]) => chunks.join(""),
            },
        ),
        can_manage_billing_group: $t({defaultMessage: "Who can manage plans and billing"}),
    };
}

// The settings that only owners may change.
const owner_settings = new Set([
    "can_create_groups",
    "can_invite_users_group",
    "can_manage_all_groups",
    "can_manage_billing_group",
    "create_multiuse_invite_group",
]);

export function get_assigned_realm_permissions(
    state: AppState,
    group: UserGroup,
): {title: string; permissions: AssignedPermission[]}[] {
    const labels = realm_setting_labels(state);
    return realm_group_setting_sections
        .map((section) => ({
            title: section.title(),
            permissions: assigned_permissions(
                state,
                group,
                "realm",
                section.settings.map((name) => ({
                    setting: name,
                    label: labels[name] ?? name,
                    can_edit: owner_settings.has(name)
                        ? is_organization_owner(state)
                        : is_organization_admin(state),
                    value: read_setting(
                        state.settings_data,
                        `realm_${name}`,
                        group_setting_value_schema,
                    ),
                })),
            ),
        }))
        .filter(({permissions}) => permissions.length > 0);
}

// The channel settings that need access to the channel's messages to
// change.
const content_access_settings = new Set(["can_add_subscribers_group", "can_subscribe_group"]);

// The channel settings that older servers do not have, for which the
// store has a placeholder.
const channel_setting_feature_levels: Record<string, number | undefined> = {
    can_resolve_topics_group: 402,
    can_create_topic_group: 441,
};

export function get_assigned_channel_permissions(
    state: AppState,
    group: UserGroup,
): {channel: ChannelInfo; permissions: AssignedPermission[]}[] {
    const fields = channel_permission_sections()
        .flatMap((section) => section.fields)
        .filter(
            ({name}) =>
                state.realm.zulip_feature_level >= (channel_setting_feature_levels[name] ?? 0),
        )
        .map(({name, label}) => ({name, label: label()}));
    return [
        ...Object.values(state.channels),
        ...Object.values(state.unsubscribed_channels),
        ...Object.values(state.archived_channels),
    ]
        .map((channel) => ({
            channel,
            permissions: assigned_permissions(
                state,
                group,
                "stream",
                fields.map(({name, label}) => ({
                    setting: name,
                    label,
                    value: channel[name],
                    can_edit: content_access_settings.has(name)
                        ? can_change_permissions_requiring_content_access(state, channel)
                        : can_change_permissions_requiring_metadata_access(state, channel),
                })),
            ),
        }))
        .filter(({permissions}) => permissions.length > 0)
        .toSorted((a, b) => a.channel.name.localeCompare(b.channel.name));
}

export function get_assigned_group_permissions(
    state: AppState,
    group: UserGroup,
    setting_label: (setting: GroupPermissionSetting) => string,
): {group: UserGroup; permissions: AssignedPermission<GroupPermissionSetting>[]}[] {
    return get_tab_groups(state, "all")
        .map((other) => ({
            group: other,
            permissions: assigned_permissions(
                state,
                group,
                "group",
                group_permission_settings.map((setting) => ({
                    setting,
                    label: setting_label(setting),
                    value: other[setting],
                    can_edit: can_manage_user_group(state, other),
                })),
            ),
        }))
        .filter(({permissions}) => permissions.length > 0);
}
