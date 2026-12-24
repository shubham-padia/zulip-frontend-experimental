// The pill inputs for a group's six group settings, in the group's
// settings and in the form to create one, as the web app's
// group_permissions.hbs.

import type {JSX} from "@solidjs/web";
import {For, createMemo} from "solid-js";

import type {GroupPermissionSettingConfig} from "../api/register.ts";
import type {GroupPermissionSetting} from "../api/user_groups.ts";
import {$t} from "../i18n.ts";
import {SettingsField} from "../settings/settings_controls.tsx";
import {use_app} from "../state/app_context.ts";
import {get_group_permission_setting_config} from "../state/group_permission_settings.ts";
import {get_group_setting_members, get_group_setting_value} from "../state/group_setting_value.ts";
import type {GroupSettingValue, UserGroup} from "../state/types.ts";

import type {MemberSelection} from "./browse_groups.ts";
import {get_tab_groups} from "./browse_groups.ts";
import {GroupMemberInput} from "./group_member_input.tsx";
import {group_permission_settings} from "./group_permissions.ts";

export function group_setting_label(setting: GroupPermissionSetting): string {
    switch (setting) {
        case "can_manage_group":
            return $t({defaultMessage: "Who can administer this group"});
        case "can_mention_group":
            return $t({defaultMessage: "Who can mention this group"});
        case "can_add_members_group":
            return $t({defaultMessage: "Who can add members to this group"});
        case "can_remove_members_group":
            return $t({defaultMessage: "Who can remove members from this group"});
        case "can_join_group":
            return $t({defaultMessage: "Who can join this group"});
        default:
            // "can_leave_group"
            return $t({defaultMessage: "Who can leave this group"});
    }
}

export type GroupPermissionValues = Record<GroupPermissionSetting, GroupSettingValue>;

// The groups a setting may name: the roles, without everyone where
// guests may not have the permission, and the active user groups,
// other than the group itself.
function setting_groups(
    roles: readonly UserGroup[],
    groups: readonly UserGroup[],
    config: GroupPermissionSettingConfig | undefined,
    group_id: number | undefined,
): UserGroup[] {
    const allow_everyone = config?.allow_everyone_group === true;
    return [
        ...roles.filter((role) => allow_everyone || role.name !== "role:everyone"),
        ...groups.filter((group) => !group.deactivated && group.id !== group_id),
    ];
}

export function GroupPermissionFields(props: {
    values: GroupPermissionValues;
    on_change: (setting: GroupPermissionSetting, value: GroupSettingValue) => void;
    // Whether a setting's input has text that is not a pill yet.
    on_text_change: (setting: GroupPermissionSetting, has_text: boolean) => void;
    // The group whose settings these are, unless it is a new group.
    group_id?: number;
    disabled?: boolean;
}): JSX.Element {
    const {state} = use_app();
    const roles = createMemo(() => get_tab_groups(state, "roles"));
    const groups = createMemo(() => get_tab_groups(state, "all"));
    return (
        <For each={group_permission_settings}>
            {(setting) => {
                const id = (): string => `group-setting-${setting}-${props.group_id ?? "new"}`;
                return (
                    <SettingsField
                        class="group-permission-field"
                        label={group_setting_label(setting)}
                        for_id={id()}
                    >
                        <div
                            data-tooltip={
                                props.disabled === true
                                    ? $t({
                                          defaultMessage:
                                              "You do not have permission to edit this setting.",
                                      })
                                    : undefined
                            }
                        >
                            <GroupMemberInput
                                class="settings-pill-field"
                                id={id()}
                                for_permission
                                permission_group={
                                    props.group_id === undefined
                                        ? undefined
                                        : state.user_groups[props.group_id]
                                }
                                selection={get_group_setting_members(props.values[setting], state)}
                                on_change={(selection: MemberSelection) => {
                                    props.on_change(
                                        setting,
                                        get_group_setting_value(selection, state),
                                    );
                                }}
                                on_text_change={(has_text) => {
                                    props.on_text_change(setting, has_text);
                                }}
                                groups={setting_groups(
                                    roles(),
                                    groups(),
                                    get_group_permission_setting_config(setting, "group", state),
                                    props.group_id,
                                )}
                                placeholder={
                                    props.disabled === true
                                        ? $t({defaultMessage: "Nobody"})
                                        : $t({defaultMessage: "Add roles, groups or users"})
                                }
                                label={group_setting_label(setting)}
                                disabled={props.disabled === true}
                            />
                        </div>
                    </SettingsField>
                );
            }}
        </For>
    );
}
