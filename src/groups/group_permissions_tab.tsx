// The "Permissions" tab of a group's settings: what the group is
// allowed to do.

import type {JSX} from "@solidjs/web";
import {For, Show, createMemo, untrack} from "solid-js";
import * as z from "zod/mini";

import {update_channel} from "../api/channels.ts";
import type {Params} from "../api/client.ts";
import {channels_settings_edit_url} from "../channels/channels_route.ts";
import {$t} from "../i18n.ts";
import {ChannelIcon, LockIcon} from "../icons.tsx";
import {update_realm} from "../settings/api/realm.ts";
import {SaveDiscardButtons, create_pending_changes} from "../settings/pending_changes.tsx";
import {SettingsCheckbox, SettingsEmptyState} from "../settings/settings_controls.tsx";
import {use_app} from "../state/app_context.ts";
import type {GroupSettingValue, UserGroup} from "../state/types.ts";
import {get_display_group_name} from "../state/user_groups.ts";
import {EmptyStateIcon} from "../views/empty_state.tsx";

import type {AssignedPermission, KeptPermissionReason} from "./assigned_permissions.ts";
import {
    get_assigned_channel_permissions,
    get_assigned_group_permissions,
    get_assigned_realm_permissions,
    value_without_group,
} from "./assigned_permissions.ts";
import {group_setting_label} from "./group_permission_fields.tsx";
import {group_edit_url} from "./groups_route.ts";

function kept_permission_text(reason: KeptPermissionReason): string {
    switch (reason.type) {
        case "inherited":
            return $t(
                {
                    defaultMessage:
                        "This group has this permission because it's a subgroup of {supergroup_name}.",
                },
                {supergroup_name: get_display_group_name(reason.supergroup.name)},
            );
        case "not_allowed":
            return $t({defaultMessage: "You are not allowed to remove this permission."});
        case "sole_holder":
            return $t({
                defaultMessage:
                    "This permission cannot be removed, as it would mean that nobody is allowed to take this action.",
            });
        default:
            return reason satisfies never;
    }
}

// The new and old value of a setting, which the server compares with
// its own so that two edits do not overwrite each other.
type RemovedPermission<Setting extends string> = {
    setting: Setting;
    new_value: GroupSettingValue;
    old_value: GroupSettingValue;
};

function removal_params(removed: RemovedPermission<string>[]): Params {
    return Object.fromEntries(
        removed.map(({setting, new_value, old_value}) => [
            setting,
            {new: new_value, old: old_value},
        ]),
    );
}

// The permissions the group has in one place, such as a channel.
// Unchecking one takes it away, once saved.
function AssignedPermissionList<Setting extends string>(props: {
    // Under which unchecked permissions are kept.
    changes_key: string;
    group: UserGroup;
    title: JSX.Element;
    permissions: AssignedPermission<Setting>[];
    // Whether to say that the user may not remove a permission.
    explain_not_allowed: boolean;
    on_remove: (removed: RemovedPermission<Setting>[]) => Promise<void>;
}): JSX.Element {
    const {state} = use_app();
    const pending = create_pending_changes(untrack(() => props.changes_key));
    const is_assigned = (setting: string): boolean =>
        props.permissions.some((permission) => permission.setting === setting);
    const remove_unchecked = async (changes: Record<string, unknown>): Promise<void> => {
        await props.on_remove(
            props.permissions
                .filter(({setting}) => Object.hasOwn(changes, setting))
                .map(({setting, value}) => ({
                    setting,
                    new_value: value_without_group(state, value, props.group),
                    old_value: value,
                })),
        );
    };
    return (
        <div>
            <div class="group-assigned-permission-header">
                <h5 class="group-assigned-permission-owner">{props.title}</h5>
                <SaveDiscardButtons pending={pending} on_save={remove_unchecked} />
            </div>
            <div class="settings-card">
                <For each={props.permissions} keyed={(permission) => permission.setting}>
                    {(permission) => {
                        const setting = untrack(() => permission().setting);
                        const assigned = (): boolean => is_assigned(setting);
                        const explanation = (): string | undefined => {
                            const reason = permission().kept_because;
                            return reason === undefined ||
                                (reason.type === "not_allowed" && !props.explain_not_allowed)
                                ? undefined
                                : kept_permission_text(reason);
                        };
                        return (
                            <SettingsCheckbox
                                class="group-assigned-permission"
                                label={permission().label}
                                checked={pending.value(setting, assigned, z.boolean())}
                                on_change={(checked) => {
                                    pending.set(setting, checked, assigned());
                                }}
                                disabled={permission().kept_because !== undefined}
                                description={explanation()}
                            />
                        );
                    }}
                </For>
            </div>
        </div>
    );
}

// The permissions the group has, as the web app's Permissions tab:
// the settings of the organization, of channels and of other groups
// that name it or a group that contains it.
export function GroupPermissionsTab(props: {group: UserGroup}): JSX.Element {
    const {state, actions, account} = use_app();
    const realm_permissions = createMemo(() => get_assigned_realm_permissions(state, props.group));
    const channel_permissions = createMemo(() =>
        get_assigned_channel_permissions(state, props.group),
    );
    const group_permissions = createMemo(() =>
        get_assigned_group_permissions(state, props.group, group_setting_label),
    );
    const all_permissions = createMemo((): AssignedPermission[] =>
        [...realm_permissions(), ...channel_permissions(), ...group_permissions()].flatMap(
            ({permissions}): AssignedPermission[] => permissions,
        ),
    );
    // Said once for all of them when the user may remove none.
    const none_allowed = createMemo(() =>
        all_permissions().every(({kept_because}) => kept_because?.type === "not_allowed"),
    );
    return (
        <div class="group-settings-section">
            <Show
                when={all_permissions().length > 0}
                fallback={
                    <div class="group-settings-empty">
                        <EmptyStateIcon icon={<LockIcon class="app-icon" />} />
                        <SettingsEmptyState>
                            {props.group.is_system_group
                                ? $t({defaultMessage: "This role has no assigned permissions."})
                                : $t({defaultMessage: "This group has no assigned permissions."})}
                        </SettingsEmptyState>
                    </div>
                }
            >
                <Show when={none_allowed()}>
                    <p class="group-settings-details">
                        {$t({defaultMessage: "You are not allowed to remove these permissions."})}
                    </p>
                </Show>
                <Show when={realm_permissions().length > 0}>
                    <section class="group-assigned-permissions">
                        <h4 class="group-settings-subtitle">
                            {$t({defaultMessage: "Organization permissions"})}
                        </h4>
                        <For each={realm_permissions()} keyed={(entry) => entry.title}>
                            {(entry) => (
                                <AssignedPermissionList
                                    changes_key={`realm:${entry().title}`}
                                    group={props.group}
                                    title={entry().title}
                                    permissions={entry().permissions}
                                    explain_not_allowed={!none_allowed()}
                                    on_remove={async (removed) => {
                                        await update_realm(account, removal_params(removed));
                                    }}
                                />
                            )}
                        </For>
                    </section>
                </Show>
                <Show when={channel_permissions().length > 0}>
                    <section class="group-assigned-permissions">
                        <h4 class="group-settings-subtitle">
                            {$t({defaultMessage: "Channel permissions"})}
                        </h4>
                        <For
                            each={channel_permissions()}
                            keyed={(entry) => entry.channel.stream_id}
                        >
                            {(entry) => (
                                <AssignedPermissionList
                                    changes_key={`channel:${entry().channel.stream_id}`}
                                    group={props.group}
                                    title={
                                        <a
                                            href={channels_settings_edit_url(
                                                entry().channel,
                                                "permissions",
                                            )}
                                        >
                                            <ChannelIcon
                                                class="group-assigned-permission-owner-icon"
                                                channel={entry().channel}
                                            />
                                            {entry().channel.name}
                                        </a>
                                    }
                                    permissions={entry().permissions}
                                    explain_not_allowed={!none_allowed()}
                                    on_remove={async (removed) => {
                                        await update_channel(
                                            account,
                                            entry().channel.stream_id,
                                            removal_params(removed),
                                        );
                                    }}
                                />
                            )}
                        </For>
                    </section>
                </Show>
                <Show when={group_permissions().length > 0}>
                    <section class="group-assigned-permissions">
                        <h4 class="group-settings-subtitle">
                            {$t({defaultMessage: "User group permissions"})}
                        </h4>
                        <For each={group_permissions()} keyed={(entry) => entry.group.id}>
                            {(entry) => (
                                <AssignedPermissionList
                                    changes_key={`group:${entry().group.id}`}
                                    group={props.group}
                                    title={
                                        <a href={group_edit_url(entry().group)}>
                                            {get_display_group_name(entry().group.name)}
                                        </a>
                                    }
                                    permissions={entry().permissions}
                                    explain_not_allowed={!none_allowed()}
                                    on_remove={async (removed) => {
                                        await actions.update_user_group(entry().group.id, {
                                            permissions: removed,
                                        });
                                    }}
                                />
                            )}
                        </For>
                    </section>
                </Show>
            </Show>
        </div>
    );
}
