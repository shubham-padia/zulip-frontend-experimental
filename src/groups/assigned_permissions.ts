// The permissions a group has, as zulip/zulip's web/src/
// group_permission_settings.ts (Apache-2.0) finds them: the settings
// of the organization, of channels and of other groups that name the
// group, or a group that contains it.

import {group_setting_value_schema} from "../api/register.ts";
import type {GroupPermissionSetting} from "../api/user_groups.ts";
import {channel_permission_sections} from "../channels/create_channel_permissions.tsx";
import {$t} from "../i18n.ts";
import {
    realm_group_setting_labels,
    realm_group_setting_sections,
} from "../settings/realm_group_setting_labels.ts";
import {read_setting} from "../settings/settings_data.ts";
import type {AppState, ChannelInfo, GroupSettingValue, UserGroup} from "../state/types.ts";

import {get_recursive_subgroup_ids, get_tab_groups} from "./browse_groups.ts";
import {group_permission_settings} from "./group_permissions.ts";

type PermissionsState = Pick<
    AppState,
    | "archived_channels"
    | "channels"
    | "current_user_id"
    | "realm"
    | "settings_data"
    | "unsubscribed_channels"
    | "user_groups"
>;

export type AssignedPermission = {
    label: string;
    // The group that gives the permission, when it is not given to
    // the group itself.
    inherited_from: UserGroup | undefined;
};

// Undefined when the group does not have the permission.
function find_assignment(
    state: PermissionsState,
    value: GroupSettingValue,
    group: UserGroup,
): Pick<AssignedPermission, "inherited_from"> | undefined {
    const assigned_ids = typeof value === "number" ? [value] : value.direct_subgroups;
    if (assigned_ids.includes(group.id)) {
        return {inherited_from: undefined};
    }
    const supergroup = assigned_ids
        .map((group_id) => state.user_groups[group_id])
        .find(
            (assigned) =>
                assigned !== undefined && get_recursive_subgroup_ids(state, assigned).has(group.id),
        );
    return supergroup === undefined ? undefined : {inherited_from: supergroup};
}

function assigned_permissions(
    state: PermissionsState,
    group: UserGroup,
    settings: {label: string; value: GroupSettingValue | undefined}[],
): AssignedPermission[] {
    return settings.flatMap(({label, value}) => {
        const assignment = value === undefined ? undefined : find_assignment(state, value, group);
        return assignment === undefined ? [] : {label, ...assignment};
    });
}

function realm_setting_labels(state: PermissionsState): Record<string, string> {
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

export function get_assigned_realm_permissions(
    state: PermissionsState,
    group: UserGroup,
): {title: string; permissions: AssignedPermission[]}[] {
    const labels = realm_setting_labels(state);
    return realm_group_setting_sections
        .map((section) => ({
            title: section.title(),
            permissions: assigned_permissions(
                state,
                group,
                section.settings.map((name) => ({
                    label: labels[name] ?? name,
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

// The channel settings that older servers do not have, for which the
// store has a placeholder.
const channel_setting_feature_levels: Record<string, number | undefined> = {
    can_resolve_topics_group: 402,
    can_create_topic_group: 441,
};

export function get_assigned_channel_permissions(
    state: PermissionsState,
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
                fields.map(({name, label}) => ({label, value: channel[name]})),
            ),
        }))
        .filter(({permissions}) => permissions.length > 0)
        .toSorted((a, b) => a.channel.name.localeCompare(b.channel.name));
}

export function get_assigned_group_permissions(
    state: PermissionsState,
    group: UserGroup,
    setting_label: (setting: GroupPermissionSetting) => string,
): {group: UserGroup; permissions: AssignedPermission[]}[] {
    return get_tab_groups(state, "all")
        .map((other) => ({
            group: other,
            permissions: assigned_permissions(
                state,
                group,
                group_permission_settings.map((setting) => ({
                    label: setting_label(setting),
                    value: other[setting],
                })),
            ),
        }))
        .filter(({permissions}) => permissions.length > 0);
}
