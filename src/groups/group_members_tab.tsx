// The "Members" tab of a group's settings, as zulip/zulip's
// web/src/user_group_edit_members.ts (Apache-2.0): who is in it, and a
// field to find them and to add users and groups.

import type {JSX} from "@solidjs/web";
import {Match, Show, Switch, createMemo, createSignal} from "solid-js";

import {UserError} from "../api/error_text.ts";
import {create_request} from "../create_request.ts";
import {$t} from "../i18n.ts";
import type {AddMembersResult, AddedMemberIds} from "../member_table/member_finder.tsx";
import {MemberFinder} from "../member_table/member_finder.tsx";
import {SettingsDialog} from "../settings/controls/settings_dialog.tsx";
import type {GroupPillSuggestion} from "../settings/group_pills.ts";
import {
    channel_suggestions,
    load_subscribers_of_channels,
    loaded_subscriber_ids,
    pill_of_suggestion,
} from "../settings/group_pills.ts";
import {SettingsSubsection} from "../settings/settings_controls.tsx";
import {get_subscriber_fetch_failure_message} from "../settings/subscriber_fetch_failure.ts";
import {use_app} from "../state/app_context.ts";
import {plain_users} from "../state/plain_state.ts";
import type {UserGroup} from "../state/types.ts";
import {
    get_display_group_name,
    get_potential_subgroups,
    is_user_in_group,
} from "../state/user_groups.ts";
import {compare_added_members, suggest_members} from "../typeahead/member_ranking.ts";

import {added_members_text} from "./added_members_text.ts";
import type {MemberSelection} from "./browse_groups.ts";
import {
    associated_subgroup_names,
    replace_group_with_members,
    selection_of_pills,
} from "./browse_groups.ts";
import {
    can_add_members_to_user_group,
    can_join_user_group,
    can_manage_user_group,
    can_remove_members_from_user_group,
    get_group_manager_ids,
} from "./group_permissions.ts";
import {RequestError} from "./group_request.tsx";

export function GroupMembersTab(props: {group: UserGroup}): JSX.Element {
    const {state, actions} = use_app();
    const remove_request = create_request();
    const [confirming_leave, set_confirming_leave] = createSignal(false);
    const can_add = (): boolean =>
        !props.group.is_system_group &&
        !props.group.deactivated &&
        can_add_members_to_user_group(state, props.group);
    const can_remove = (): boolean =>
        !props.group.is_system_group &&
        !props.group.deactivated &&
        can_remove_members_from_user_group(state, props.group);
    const is_member = (): boolean => is_user_in_group(props.group.id, state.current_user_id, state);
    const potential_subgroups = createMemo(() => get_potential_subgroups(props.group, state));
    const user_name = (user_id: number): string =>
        state.users[user_id]?.full_name ?? $t({defaultMessage: "Unknown user"});

    const manager_ids = createMemo(() => get_group_manager_ids(state, props.group));
    function suggest(query: string): GroupPillSuggestion[] {
        if (query.startsWith("#")) {
            return channel_suggestions(query, state, new Set());
        }
        const member_ids = new Set(props.group.members);
        return suggest_members({
            query,
            groups: potential_subgroups(),
            users: Object.values(plain_users(state)).filter(
                (user) => user.is_active && !member_ids.has(user.user_id),
            ),
            compare: (a, b) => compare_added_members(a, b, false),
        });
    }

    async function add(
        items: readonly GroupPillSuggestion[],
        {in_place_of_group}: {in_place_of_group: boolean},
    ): Promise<AddMembersResult> {
        const group_id = props.group.id;
        const direct_member_ids = new Set(props.group.members);
        const chosen = selection_of_pills(items.map((item) => pill_of_suggestion(item)));
        const {channel_ids} = chosen;
        let {user_ids, group_ids}: MemberSelection = chosen;
        if (in_place_of_group) {
            for (const id of group_ids) {
                ({user_ids, group_ids} = replace_group_with_members(
                    state,
                    {user_ids, group_ids},
                    id,
                ));
            }
        }
        const failed_channel = await load_subscribers_of_channels(channel_ids, state, actions);
        if (failed_channel !== undefined) {
            throw new UserError(get_subscriber_fetch_failure_message(failed_channel));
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
        const potential_ids = new Set(potential_subgroups().map((group) => group.id));
        const new_group_ids = group_ids.filter((id) => potential_ids.has(id));
        if (new_user_ids.length > 0) {
            await actions.update_user_group_membership(group_id, "members", {
                add: new_user_ids,
                delete: [],
            });
        }
        if (new_group_ids.length > 0) {
            await actions.update_user_group_membership(group_id, "subgroups", {
                add: new_group_ids,
                delete: [],
            });
        }
        return {
            user_ids: new_user_ids,
            group_ids: new_group_ids,
            lines:
                in_place_of_group || channel_ids.length > 0
                    ? added_members_text({
                          users: new_user_ids.map((id) => user_name(id)),
                          groups: new_group_ids.map((id) =>
                              get_display_group_name(state.user_groups[id]?.name ?? ""),
                          ),
                          already_members: active_ids
                              .filter((id) => direct_member_ids.has(id))
                              .map((id) => user_name(id)),
                          ignored_deactivated: chosen_user_ids
                              .filter((id) => is_deactivated(id))
                              .map((id) => user_name(id)),
                      })
                    : [],
        };
    }

    async function undo_add({user_ids, group_ids}: AddedMemberIds): Promise<void> {
        const group_id = props.group.id;
        if (user_ids.length > 0) {
            await actions.update_user_group_membership(group_id, "members", {
                add: [],
                delete: user_ids,
            });
        }
        if (group_ids.length > 0) {
            await actions.update_user_group_membership(group_id, "subgroups", {
                add: [],
                delete: group_ids,
            });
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
                            {subgroup_names: associated_subgroup_names(props.group, state)},
                        )}
                    </Match>
                    <Match when={is_member()}>
                        {$t(
                            {
                                defaultMessage:
                                    "You are a member of this group because you are a member of a subgroup ({subgroup_names}).",
                            },
                            {subgroup_names: associated_subgroup_names(props.group, state)},
                        )}
                    </Match>
                    <Match when={true}>
                        {props.group.is_system_group
                            ? $t({defaultMessage: "You do not have this role."})
                            : $t({defaultMessage: "You are not a member of this group."})}
                    </Match>
                </Switch>
            </p>
            <SettingsSubsection plain title={$t({defaultMessage: "Members"})}>
                <RequestError error={remove_request.error()} />
                <MemberFinder
                    label={$t({defaultMessage: "Members"})}
                    group_ids={props.group.direct_subgroup_ids}
                    user_ids={props.group.members}
                    manager_ids={manager_ids()}
                    takes_groups
                    can_add={can_add()}
                    suggest={suggest}
                    on_add={add}
                    can_undo_add={({user_ids, group_ids}) =>
                        (user_ids.length === 0 || can_remove()) &&
                        (group_ids.length === 0 || can_manage_user_group(state, props.group))
                    }
                    on_undo_add={undo_add}
                    remove_label={$t({defaultMessage: "Remove"})}
                    can_remove={can_remove}
                    is_removing={remove_request.pending}
                    on_remove={(member) => {
                        on_remove(member.type === "user" ? "members" : "subgroups", member.id);
                    }}
                    can_restore={(member) =>
                        can_add() ||
                        (member.type === "user" &&
                            member.id === state.current_user_id &&
                            can_join_user_group(state, props.group))
                    }
                    on_restore={async (member) =>
                        actions.update_user_group_membership(
                            props.group.id,
                            member.type === "user" ? "members" : "subgroups",
                            {add: [member.id], delete: []},
                        )
                    }
                    not_in_text={$t({defaultMessage: "Not in the group"})}
                    in_text={$t({defaultMessage: "In the group"})}
                    nobody_called_text={(query) =>
                        $t({defaultMessage: "Nobody in the group is called “{query}”."}, {query})
                    }
                    empty_text={$t({defaultMessage: "This group has no members."})}
                >
                    <Show when={!props.group.is_system_group && !props.group.deactivated}>
                        <p class="channel-settings-hint group-settings-hint member-finder-hint">
                            <Show
                                when={can_add()}
                                fallback={$t({
                                    defaultMessage:
                                        "You are not allowed to add members to this group",
                                })}
                            >
                                {$t({
                                    defaultMessage:
                                        "Enter a user role, user group, or #channel to add multiple users at once.",
                                })}
                            </Show>
                        </p>
                    </Show>
                </MemberFinder>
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
