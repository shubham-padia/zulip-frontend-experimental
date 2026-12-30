// The rules for a group's six group settings, in the group's
// settings and in the form to create one, as the web app's
// group_permissions.hbs.

import type {JSX} from "@solidjs/web";
import {For, Show} from "solid-js";

import type {GroupPermissionSetting} from "../api/user_groups.ts";
import {$t} from "../i18n.ts";
import type {OtherHolders, PermissionSentence} from "../permission_rule/permission_rule.tsx";
import {PermissionRule} from "../permission_rule/permission_rule.tsx";
import {use_app} from "../state/app_context.ts";
import {get_group_permission_setting_config} from "../state/group_permission_settings.ts";
import type {GroupSettingValue} from "../state/types.ts";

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

const group_setting_sentences: Record<GroupPermissionSetting, PermissionSentence> = {
    can_manage_group: {defaultMessage: "{who} can administer this group."},
    can_mention_group: {defaultMessage: "{who} can mention this group."},
    can_add_members_group: {defaultMessage: "{who} can add members to this group."},
    can_remove_members_group: {defaultMessage: "{who} can remove members from this group."},
    can_join_group: {defaultMessage: "{who} can join this group."},
    can_leave_group: {defaultMessage: "{who} can leave this group."},
};

// As group_permissions.ts, whoever may do more may also do less.
function other_holders(setting: GroupPermissionSetting): OtherHolders | undefined {
    switch (setting) {
        case "can_manage_group":
            return {
                only: $t({defaultMessage: "Only those who can administer all groups"}),
                also: $t({defaultMessage: "Also those who can administer all groups"}),
            };
        case "can_add_members_group":
        case "can_remove_members_group":
            return {
                only: $t({defaultMessage: "Only those who can administer this group"}),
                also: $t({defaultMessage: "Also those who can administer this group"}),
            };
        case "can_join_group":
            return {
                only: $t({defaultMessage: "Only those who can add members to this group"}),
                also: $t({defaultMessage: "Also those who can add members to this group"}),
            };
        case "can_leave_group":
            return {
                only: $t({defaultMessage: "Only those who can remove members from this group"}),
                also: $t({defaultMessage: "Also those who can remove members from this group"}),
            };
        case "can_mention_group":
            break;
    }
    return undefined;
}

export function GroupPermissionFields(props: {
    values: GroupPermissionValues;
    on_change: (setting: GroupPermissionSetting, value: GroupSettingValue) => void;
    // The group whose settings these are, unless it is a new group.
    group_id?: number;
    disabled?: boolean;
}): JSX.Element {
    const {state} = use_app();
    return (
        <For each={group_permission_settings}>
            {(setting) => (
                <Show when={get_group_permission_setting_config(setting, "group", state)}>
                    {(config) => (
                        <PermissionRule
                            sentence={group_setting_sentences[setting]}
                            label={group_setting_label(setting)}
                            value={props.values[setting]}
                            config={config()}
                            others={other_holders(setting)}
                            // As zerver/views/user_groups.py, where guests
                            // can't even leave a group.
                            refuses_guests={setting !== "can_mention_group"}
                            permission_group={state.user_groups[props.group_id ?? -1]}
                            on_change={(value) => {
                                props.on_change(setting, value);
                            }}
                            disabled={props.disabled === true}
                            tooltip={
                                props.disabled === true
                                    ? $t({
                                          defaultMessage:
                                              "You do not have permission to edit this setting.",
                                      })
                                    : undefined
                            }
                        />
                    )}
                </Show>
            )}
        </For>
    );
}
