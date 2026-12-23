// The "General" tab of a group's settings: who may manage, mention, join
// and leave it.

import type {JSX} from "@solidjs/web";
import {Show} from "solid-js";

import {group_setting_value_schema} from "../api/register.ts";
import type {GroupPermissionSetting} from "../api/user_groups.ts";
import {$t} from "../i18n.ts";
import {CreationDetails} from "../settings/controls/creation_details.tsx";
import {create_picker_texts} from "../settings/controls/picker_texts.ts";
import {SaveDiscardButtons, create_pending_changes} from "../settings/pending_changes.tsx";
import {SettingsSubsection} from "../settings/settings_controls.tsx";
import {use_app} from "../state/app_context.ts";
import type {GroupSettingValue, UserGroup} from "../state/types.ts";

import {same_setting_value} from "./browse_groups.ts";
import type {GroupPermissionValues} from "./group_permission_fields.tsx";
import {GroupPermissionFields} from "./group_permission_fields.tsx";
import {can_manage_user_group, group_permission_settings} from "./group_permissions.ts";

export function GroupGeneralTab(props: {group: UserGroup}): JSX.Element {
    const {state, actions} = use_app();
    const can_manage = (): boolean => can_manage_user_group(state, props.group);
    const pending = create_pending_changes("general");
    const texts = create_picker_texts();
    const value_of = (setting: GroupPermissionSetting): GroupSettingValue =>
        pending.value(setting, () => props.group[setting], group_setting_value_schema);
    const values = (): GroupPermissionValues => ({
        can_manage_group: value_of("can_manage_group"),
        can_mention_group: value_of("can_mention_group"),
        can_add_members_group: value_of("can_add_members_group"),
        can_remove_members_group: value_of("can_remove_members_group"),
        can_join_group: value_of("can_join_group"),
        can_leave_group: value_of("can_leave_group"),
    });
    async function save(): Promise<void> {
        await actions.update_user_group(props.group.id, {
            permissions: group_permission_settings
                .filter((setting) => !same_setting_value(value_of(setting), props.group[setting]))
                .map((setting) => ({
                    setting,
                    new_value: value_of(setting),
                    old_value: props.group[setting],
                })),
        });
    }

    return (
        <>
            <Show when={props.group.deactivated}>
                <p class="group-settings-banner">
                    {$t({
                        defaultMessage:
                            "This group is deactivated. It can't be mentioned or used for any permissions.",
                    })}
                </p>
            </Show>
            <Show when={!props.group.is_system_group}>
                <SettingsSubsection
                    title={$t({defaultMessage: "Group permissions"})}
                    status={
                        <SaveDiscardButtons
                            pending={pending}
                            save_disabled={texts.any()}
                            on_save={save}
                        />
                    }
                >
                    <GroupPermissionFields
                        values={values()}
                        group_id={props.group.id}
                        disabled={!can_manage()}
                        on_text_change={(setting, has_text) => {
                            texts.on_text_change(setting)(has_text);
                        }}
                        on_change={(setting, value) => {
                            const server_value = props.group[setting];
                            pending.set(
                                setting,
                                same_setting_value(value, server_value) ? server_value : value,
                                server_value,
                            );
                        }}
                    />
                </SettingsSubsection>
            </Show>
            <p class="channel-settings-creation group-settings-details">
                <Show when={!props.group.is_system_group && props.group.date_created}>
                    {(date_created) => (
                        <>
                            <CreationDetails
                                creator_id={props.group.creator_id}
                                date_created={date_created()}
                            />{" "}
                        </>
                    )}
                </Show>
                {$t({defaultMessage: "Group ID: {group_id}."}, {group_id: props.group.id})}
            </p>
        </>
    );
}
