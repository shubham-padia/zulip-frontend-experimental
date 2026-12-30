// A user group's settings, in the right pane of the user groups
// overlay, as the web app's user_group_edit.ts and
// user_group_edit_members.ts: its name and buttons, then the
// General, Members and Permissions tabs.

import "../channels/channel_settings.css";
import "../controls/field.css";
import type {JSX} from "@solidjs/web";
import {Match, Show, Switch, createSignal} from "solid-js";

import {Button} from "../controls/button.tsx";
import {create_request} from "../create_request.ts";
import {$t} from "../i18n.ts";
import {EditLineIcon} from "../icons.tsx";
import {TabLinks} from "../layout/tabs.tsx";
import {SettingsDialog} from "../settings/controls/settings_dialog.tsx";
import {KeptChangesContext, create_kept_changes} from "../settings/pending_changes.tsx";
import {use_app} from "../state/app_context.ts";
import type {UserGroup} from "../state/types.ts";
import {get_display_group_name, is_user_in_group} from "../state/user_groups.ts";

import {associated_subgroup_names} from "./browse_groups.ts";
import {DeactivateGroupDialog} from "./deactivate_group_dialog.tsx";
import {EditGroupDialog} from "./edit_group_dialog.tsx";
import {GroupGeneralTab} from "./group_general_tab.tsx";
import {GroupMembersTab} from "./group_members_tab.tsx";
import {
    can_join_user_group,
    can_leave_user_group,
    can_manage_user_group,
} from "./group_permissions.ts";
import {GroupPermissionsTab} from "./group_permissions_tab.tsx";
import {RequestError} from "./group_request.tsx";
import {GroupTile} from "./group_tile.tsx";
import type {GroupSettingsTab} from "./groups_route.ts";
import {group_edit_url} from "./groups_route.ts";

// Asks before joining a group directly that the user is already in
// through a subgroup, as the web app's
// confirm_join_group_direct_member.hbs.
function JoinGroupDialog(props: {
    group: UserGroup;
    on_submit: () => Promise<void>;
    on_close: () => void;
}): JSX.Element {
    const {state} = use_app();
    return (
        <SettingsDialog
            title={$t({defaultMessage: "Join group?"})}
            submit_label={$t({defaultMessage: "Confirm"})}
            on_submit={props.on_submit}
            on_close={props.on_close}
        >
            <p>
                {$t(
                    {
                        defaultMessage:
                            "You are already a member of this group because you are a member of a subgroup ({subgroup_names}). Are you sure you want to join it directly as well?",
                    },
                    {subgroup_names: associated_subgroup_names(props.group, state)},
                )}
            </p>
        </SettingsDialog>
    );
}

function GroupTitle(props: {group: UserGroup}): JSX.Element {
    const {state, actions} = use_app();
    const request = create_request();
    const [confirming_deactivation, set_confirming_deactivation] = createSignal(false);
    const [confirming_join, set_confirming_join] = createSignal(false);
    const [editing, set_editing] = createSignal(false);
    const can_manage = (): boolean => can_manage_user_group(state, props.group);
    const is_direct_member = (): boolean => props.group.members.includes(state.current_user_id);
    const can_join_or_leave = (): boolean =>
        !props.group.deactivated &&
        (is_direct_member()
            ? can_leave_user_group(state, props.group)
            : can_join_user_group(state, props.group));
    async function update_membership(): Promise<void> {
        const me = [state.current_user_id];
        await actions.update_user_group_membership(
            props.group.id,
            "members",
            is_direct_member() ? {add: [], delete: me} : {add: me, delete: []},
        );
    }

    function join_or_leave(): void {
        if (!is_direct_member() && is_user_in_group(props.group.id, state.current_user_id, state)) {
            set_confirming_join(true);
            return;
        }
        void request.run(update_membership);
    }

    // As the web app's tooltip, only while the button does nothing.
    const membership_hint = (): string | undefined => {
        if (props.group.deactivated || can_join_or_leave()) {
            return undefined;
        }
        return is_direct_member()
            ? $t({defaultMessage: "You do not have permission to leave this group."})
            : $t({defaultMessage: "You do not have permission to join this group."});
    };

    return (
        <>
            <div class="channel-settings-header">
                <GroupTile class="channel-settings-tile" />
                <div class="channel-settings-heading">
                    <h3 class="channel-settings-title-name">
                        <span dir="auto" class="group-settings-name-text">
                            {get_display_group_name(props.group.name)}
                        </span>
                        <Show when={props.group.deactivated}>
                            <span class="group-settings-deactivated-tag">
                                {$t({defaultMessage: "Deactivated"})}
                            </span>
                        </Show>
                    </h3>
                    <p class="channel-settings-description group-settings-description">
                        {props.group.description === ""
                            ? $t({defaultMessage: "No description."})
                            : props.group.description}
                    </p>
                </div>
            </div>
            <Show when={!props.group.is_system_group}>
                <div class="channel-settings-title-buttons">
                    <span data-tooltip={membership_hint()}>
                        <Button
                            variant={is_direct_member() ? "secondary" : "primary"}
                            class="group-settings-join"
                            disabled={!can_join_or_leave() || request.pending()}
                            aria-busy={request.pending() ? "true" : undefined}
                            onClick={() => {
                                join_or_leave();
                            }}
                        >
                            {is_direct_member()
                                ? $t({defaultMessage: "Leave group"})
                                : $t({defaultMessage: "Join group"})}
                        </Button>
                    </span>
                    <Show when={can_manage()}>
                        <button
                            type="button"
                            class="channel-settings-menu-button group-settings-edit"
                            aria-label={$t({defaultMessage: "Change group info"})}
                            data-tooltip={$t({defaultMessage: "Change group info"})}
                            onClick={() => {
                                set_editing(true);
                            }}
                        >
                            <EditLineIcon class="channel-settings-button-icon" />
                        </button>
                    </Show>
                    <Show when={can_manage()}>
                        <Show
                            when={props.group.deactivated}
                            fallback={
                                <Button
                                    variant="secondary"
                                    class="group-settings-deactivate"
                                    onClick={() => {
                                        set_confirming_deactivation(true);
                                    }}
                                >
                                    {$t({defaultMessage: "Deactivate group"})}
                                </Button>
                            }
                        >
                            <Button
                                variant="secondary"
                                class="group-settings-reactivate"
                                disabled={request.pending()}
                                onClick={() => {
                                    void request.run(async () => {
                                        await actions.update_user_group(props.group.id, {
                                            deactivated: false,
                                        });
                                    });
                                }}
                            >
                                {$t({defaultMessage: "Reactivate group"})}
                            </Button>
                        </Show>
                    </Show>
                </div>
            </Show>
            <Show when={editing()}>
                <EditGroupDialog
                    group={props.group}
                    focus="description"
                    on_close={() => {
                        set_editing(false);
                    }}
                />
            </Show>
            <Show when={confirming_deactivation() && !props.group.deactivated}>
                <DeactivateGroupDialog
                    group={props.group}
                    on_close={() => {
                        set_confirming_deactivation(false);
                    }}
                />
            </Show>
            <Show when={confirming_join()}>
                <JoinGroupDialog
                    group={props.group}
                    on_submit={update_membership}
                    on_close={() => {
                        set_confirming_join(false);
                    }}
                />
            </Show>
            <RequestError error={request.error()} />
        </>
    );
}

// The tab a group row opens: the last one the user chose, as the web
// app's select_tab.
const [remembered_tab, set_remembered_tab] = createSignal<GroupSettingsTab>("general");
export {remembered_tab};

export function remember_group_settings_tab(tab: GroupSettingsTab): void {
    set_remembered_tab(tab);
}

export function GroupSettings(props: {group: UserGroup; tab: GroupSettingsTab}): JSX.Element {
    const kept_changes = create_kept_changes();
    // A deactivated group has no permissions.
    const is_disabled = (tab: GroupSettingsTab): boolean =>
        tab === "permissions" && props.group.deactivated;
    const shown_tab = (): GroupSettingsTab => (is_disabled(props.tab) ? "general" : props.tab);
    const tabs = (): {tab: GroupSettingsTab; label: string; count?: number}[] => [
        {tab: "general", label: $t({defaultMessage: "General"})},
        {
            tab: "members",
            label: $t({defaultMessage: "Members"}),
            count: props.group.members.length + props.group.direct_subgroup_ids.length,
        },
        {tab: "permissions", label: $t({defaultMessage: "Permissions"})},
    ];
    return (
        <div class="channel-settings group-settings" data-group-id={props.group.id}>
            <GroupTitle group={props.group} />
            <TabLinks
                class="channel-settings-tabs group-settings-tabs"
                label={$t({defaultMessage: "Group settings"})}
                value={shown_tab()}
                tabs={tabs().map(({tab, label, count}) => ({
                    key: tab,
                    label,
                    count,
                    href: group_edit_url(props.group, tab),
                    disabled: is_disabled(tab),
                }))}
                on_click={remember_group_settings_tab}
            />
            <div class="channel-settings-content">
                <KeptChangesContext value={kept_changes}>
                    <Switch>
                        <Match when={shown_tab() === "members"}>
                            <GroupMembersTab group={props.group} />
                        </Match>
                        <Match when={shown_tab() === "permissions"}>
                            <GroupPermissionsTab group={props.group} />
                        </Match>
                        <Match when={true}>
                            <GroupGeneralTab group={props.group} />
                        </Match>
                    </Switch>
                </KeptChangesContext>
            </div>
        </div>
    );
}
