// The "Members" tab of a group's settings, as zulip/zulip's
// web/src/user_group_edit_members.ts (Apache-2.0): an input to add
// users and groups, and the list of members.

import type {JSX} from "@solidjs/web";
import {For, Match, Show, Switch, createMemo, createSignal} from "solid-js";

import {Button} from "../controls/button.tsx";
import {$t} from "../i18n.ts";
import {MemberTable} from "../member_table/member_table.tsx";
import {SettingsDialog} from "../settings/controls/settings_dialog.tsx";
import {load_subscribers_of_channels, loaded_subscriber_ids} from "../settings/group_pills.ts";
import {
    SettingsBanner,
    SettingsFilterInput,
    SettingsSubsection,
} from "../settings/settings_controls.tsx";
import {subscriber_fetch_failure} from "../settings/subscriber_fetch_failure.ts";
import {use_app} from "../state/app_context.ts";
import type {UserGroup} from "../state/types.ts";
import {is_user_in_group} from "../state/user_groups.ts";
import {get_display_group_name} from "../typeahead/people_ranking.ts";

import type {AddedMembers} from "./added_members_text.ts";
import {added_members_text} from "./added_members_text.ts";
import type {MemberSelection} from "./browse_groups.ts";
import {associated_subgroup_names, can_be_subgroup, get_tab_groups} from "./browse_groups.ts";
import {AddMembersHint, GroupMemberInput} from "./group_member_input.tsx";
import {
    can_add_members_to_user_group,
    can_join_user_group,
    can_remove_members_from_user_group,
} from "./group_permissions.ts";
import {RequestError, create_request} from "./group_request.tsx";

export function GroupMembersTab(props: {group: UserGroup}): JSX.Element {
    const {state, actions} = use_app();
    const [filter, set_filter] = createSignal("");
    const [has_text, set_has_text] = createSignal(false);
    const [to_add, set_to_add] = createSignal<MemberSelection>({user_ids: [], group_ids: []});
    const nothing_to_add = (): boolean => {
        const {user_ids, group_ids, channel_ids = []} = to_add();
        return user_ids.length + group_ids.length + channel_ids.length === 0;
    };
    const add_request = create_request();
    const [added, set_added] = createSignal<AddedMembers>();
    const remove_request = create_request();
    const [confirming_leave, set_confirming_leave] = createSignal(false);
    const can_add = (): boolean => can_add_members_to_user_group(state, props.group);
    const can_remove = (): boolean =>
        !props.group.is_system_group &&
        !props.group.deactivated &&
        can_remove_members_from_user_group(state, props.group);
    const is_member = (): boolean => is_user_in_group(props.group.id, state.current_user_id, state);
    const subgroup_candidates = createMemo(() =>
        [...get_tab_groups(state, "roles"), ...get_tab_groups(state, "all")].filter((group) =>
            can_be_subgroup(state, group, props.group),
        ),
    );
    const user_name = (user_id: number): string =>
        state.users[user_id]?.full_name ?? $t({defaultMessage: "Unknown user"});

    async function add(): Promise<void> {
        const {user_ids, group_ids, channel_ids = []} = to_add();
        const group_id = props.group.id;
        const direct_member_ids = new Set(props.group.members);
        set_added(undefined);
        let failed_channel: string | undefined;
        let result: AddedMembers | undefined;
        const ok = await add_request.run(async () => {
            failed_channel = await load_subscribers_of_channels(channel_ids, state, actions);
            if (failed_channel !== undefined) {
                return;
            }
            const chosen_user_ids = [
                ...new Set([
                    ...user_ids,
                    ...channel_ids.flatMap((id) => loaded_subscriber_ids(id, state)),
                ]),
            ];
            const is_deactivated = (id: number): boolean => state.users[id]?.is_active === false;
            const active_ids = chosen_user_ids.filter((id) => !is_deactivated(id));
            const new_user_ids = active_ids.filter((id) => !direct_member_ids.has(id));
            result = {
                users: new_user_ids.map((id) => user_name(id)),
                groups: group_ids.map((id) =>
                    get_display_group_name(state.user_groups[id]?.name ?? ""),
                ),
                already_members: active_ids
                    .filter((id) => direct_member_ids.has(id))
                    .map((id) => user_name(id)),
                ignored_deactivated: chosen_user_ids
                    .filter((id) => is_deactivated(id))
                    .map((id) => user_name(id)),
            };
            if (new_user_ids.length > 0) {
                await actions.update_user_group_membership(group_id, "members", {
                    add: new_user_ids,
                    delete: [],
                });
            }
            if (group_ids.length > 0) {
                await actions.update_user_group_membership(group_id, "subgroups", {
                    add: group_ids,
                    delete: [],
                });
            }
        });
        if (failed_channel !== undefined) {
            add_request.set_error(subscriber_fetch_failure(failed_channel));
            return;
        }
        // The user may have opened another group meanwhile.
        if (ok && props.group.id === group_id) {
            set_to_add({user_ids: [], group_ids: []});
            set_added(result);
        }
    }

    async function remove(kind: "members" | "subgroups", id: number): Promise<void> {
        await actions.update_user_group_membership(props.group.id, kind, {add: [], delete: [id]});
    }

    function on_remove(kind: "members" | "subgroups", id: number): void {
        // As the web app, leaving a group the user could not rejoin
        // asks first.
        if (
            kind === "members" &&
            id === state.current_user_id &&
            !can_join_user_group(state, props.group)
        ) {
            set_confirming_leave(true);
            return;
        }
        void remove_request.run(async () => remove(kind, id));
    }

    return (
        <div class="group-settings-section">
            <p class="group-membership-status">
                <Switch>
                    <Match when={props.group.members.includes(state.current_user_id)}>
                        {props.group.is_system_group
                            ? $t({defaultMessage: "You have this role."})
                            : $t({defaultMessage: "You are a member of this group."})}
                    </Match>
                    <Match when={is_member() && props.group.is_system_group}>
                        {$t(
                            {
                                defaultMessage:
                                    "You have this role because you have a higher role ({subgroup_names}).",
                            },
                            {subgroup_names: associated_subgroup_names(state, props.group)},
                        )}
                    </Match>
                    <Match when={is_member()}>
                        {$t(
                            {
                                defaultMessage:
                                    "You are a member of this group because you are a member of a subgroup ({subgroup_names}).",
                            },
                            {subgroup_names: associated_subgroup_names(state, props.group)},
                        )}
                    </Match>
                    <Match when={true}>
                        {props.group.is_system_group
                            ? $t({defaultMessage: "You do not have this role."})
                            : $t({defaultMessage: "You are not a member of this group."})}
                    </Match>
                </Switch>
            </p>
            <Show when={!props.group.is_system_group && !props.group.deactivated}>
                <form
                    class="group-add-members"
                    novalidate
                    onSubmit={(event) => {
                        event.preventDefault();
                        void add();
                    }}
                >
                    <SettingsSubsection title={$t({defaultMessage: "Add members"})}>
                        <div
                            class="channel-settings-add-subscribers group-add-members-row"
                            data-tooltip={
                                can_add()
                                    ? undefined
                                    : $t({
                                          defaultMessage:
                                              "You are not allowed to add members to this group",
                                      })
                            }
                        >
                            <GroupMemberInput
                                class="settings-pill-field"
                                selection={to_add()}
                                excluded_user_ids={props.group.members}
                                on_change={set_to_add}
                                on_text_change={set_has_text}
                                groups={subgroup_candidates()}
                                allow_channels
                                allow_expand
                                placeholder={$t({
                                    defaultMessage:
                                        "Add users or groups. Use #channelname to add all subscribers.",
                                })}
                                label={$t({defaultMessage: "Add members"})}
                                disabled={!can_add() || add_request.pending()}
                                on_submit={() => {
                                    void add();
                                }}
                            />
                            <span
                                data-tooltip={
                                    can_add() && !add_request.pending() && nothing_to_add()
                                        ? $t({defaultMessage: "Enter who should be added."})
                                        : undefined
                                }
                            >
                                <Button
                                    type="submit"
                                    variant="secondary"
                                    class="group-add-members-submit"
                                    disabled={
                                        !can_add() ||
                                        add_request.pending() ||
                                        nothing_to_add() ||
                                        has_text()
                                    }
                                >
                                    {$t({defaultMessage: "Add"})}
                                </Button>
                            </span>
                        </div>
                        <p class="channel-settings-hint group-settings-hint">
                            <AddMembersHint />
                        </p>
                        <RequestError error={add_request.error()} />
                        <Show when={added()}>
                            {(result) => (
                                <SettingsBanner variant="success">
                                    <For each={added_members_text(result())}>
                                        {(line) => <p>{line}</p>}
                                    </For>
                                </SettingsBanner>
                            )}
                        </Show>
                    </SettingsSubsection>
                </form>
            </Show>
            <SettingsSubsection
                plain
                title={$t({defaultMessage: "Members"})}
                status={
                    <SettingsFilterInput
                        value={filter()}
                        label={$t({defaultMessage: "Filter members"})}
                        on_input={set_filter}
                    />
                }
            >
                <RequestError error={remove_request.error()} />
                <MemberTable
                    label={$t({defaultMessage: "Members"})}
                    group_ids={props.group.direct_subgroup_ids}
                    user_ids={props.group.members}
                    filter={filter()}
                    empty_message={$t({defaultMessage: "This group has no members."})}
                    no_match_message={$t({
                        defaultMessage: "No group members match your current filter.",
                    })}
                    remove_label={$t({defaultMessage: "Remove"})}
                    can_remove={can_remove}
                    is_removing={remove_request.pending}
                    on_remove={(member) => {
                        on_remove(member.type === "user" ? "members" : "subgroups", member.id);
                    }}
                />
            </SettingsSubsection>
            <Show when={confirming_leave()}>
                <SettingsDialog
                    title={$t(
                        {defaultMessage: "Leave {group_name}"},
                        {group_name: get_display_group_name(props.group.name)},
                    )}
                    submit_label={$t({defaultMessage: "Confirm"})}
                    submit_variant="danger"
                    on_submit={async () => remove("members", state.current_user_id)}
                    on_close={() => {
                        set_confirming_leave(false);
                    }}
                >
                    <p>
                        {$t({
                            defaultMessage:
                                "Once you leave this group, you will not be able to rejoin.",
                        })}
                    </p>
                </SettingsDialog>
            </Show>
        </div>
    );
}
