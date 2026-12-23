// The second step of creating a group, choosing its members, as
// zulip/zulip's user_group_create_members.ts (Apache-2.0): an input of
// users, groups and channels to add, and a preview of the members.
// Removing one from the preview crosses them out, whichever pills
// stand for them, until they are added back.

import type {JSX} from "@solidjs/web";
import {createEffect, createMemo, createSignal} from "solid-js";

import {$t} from "../i18n.ts";
import {MemberTable} from "../member_table/member_table.tsx";
import {load_subscribers_of_channels, loaded_subscriber_ids} from "../settings/group_pills.ts";
import {SettingsFilterInput} from "../settings/settings_controls.tsx";
import {use_app} from "../state/app_context.ts";
import type {AppState} from "../state/types.ts";

import type {ChosenMembers, MemberSelection} from "./browse_groups.ts";
import {can_be_subgroup, get_tab_groups} from "./browse_groups.ts";
import {AddMembersHint, GroupMemberInput} from "./group_member_input.tsx";

// The users that the pills stand for, with the loaded subscribers of
// their channels.
function user_ids_of_selection(
    {user_ids, channel_ids = []}: MemberSelection,
    state: Pick<AppState, "users" | "channel_subscribers">,
): number[] {
    const subscriber_ids = channel_ids
        .flatMap((channel_id) => loaded_subscriber_ids(channel_id, state))
        .filter((user_id) => state.users[user_id]?.is_active === true);
    return [...new Set([...user_ids, ...subscriber_ids])];
}

export function chosen_member_ids(
    chosen: ChosenMembers,
    state: Pick<AppState, "users" | "channel_subscribers">,
): {user_ids: number[]; group_ids: number[]} {
    return {
        user_ids: user_ids_of_selection(chosen.selection, state).filter(
            (user_id) => !chosen.removed_user_ids.includes(user_id),
        ),
        group_ids: chosen.selection.group_ids.filter(
            (group_id) => !chosen.removed_group_ids.includes(group_id),
        ),
    };
}

export function CreateGroupMembers(props: {
    input_id: string;
    chosen: ChosenMembers;
    on_change: (chosen: ChosenMembers) => void;
    on_text_change: (has_text: boolean) => void;
    // For an Enter in the empty input.
    on_submit: () => void;
    // While the group is created, so that the preview stays as sent.
    disabled: boolean;
}): JSX.Element {
    const {state, actions} = use_app();
    const [filter, set_filter] = createSignal("");
    const user_ids = createMemo(() => user_ids_of_selection(props.chosen.selection, state));
    const subgroup_candidates = createMemo(() =>
        [...get_tab_groups(state, "roles"), ...get_tab_groups(state, "all")].filter((group) =>
            can_be_subgroup(state, group, undefined),
        ),
    );
    // A channel's subscribers join the preview once fetched.
    createEffect(
        () => props.chosen.selection.channel_ids ?? [],
        (channel_ids) => {
            void load_subscribers_of_channels(channel_ids, state, actions);
        },
    );

    return (
        <>
            <div class="create-channel-field">
                <label class="create-channel-label" for={props.input_id}>
                    {$t({defaultMessage: "Choose members"})}
                </label>
                <GroupMemberInput
                    id={props.input_id}
                    selection={props.chosen.selection}
                    excluded_user_ids={user_ids()}
                    on_change={(selection) => {
                        props.on_change({...props.chosen, selection});
                    }}
                    on_text_change={props.on_text_change}
                    on_submit={props.on_submit}
                    groups={subgroup_candidates()}
                    allow_channels
                    allow_expand
                    disabled={props.disabled}
                    placeholder={$t({
                        defaultMessage:
                            "Add users or groups. Use #channelname to add all subscribers.",
                    })}
                    label={$t({defaultMessage: "Members"})}
                />
                <p class="create-channel-hint">
                    <AddMembersHint />
                </p>
            </div>
            <div class="create-channel-preview-header">
                <h4 class="create-channel-label">{$t({defaultMessage: "Members preview"})}</h4>
                <SettingsFilterInput
                    value={filter()}
                    label={$t({defaultMessage: "Filter members"})}
                    on_input={set_filter}
                />
            </div>
            <MemberTable
                label={$t({defaultMessage: "Members preview"})}
                group_ids={props.chosen.selection.group_ids}
                user_ids={user_ids()}
                filter={filter()}
                empty_message={$t({defaultMessage: "This group has no members."})}
                no_match_message={$t({
                    defaultMessage: "No group members match your current filter.",
                })}
                remove_label={$t({defaultMessage: "Remove"})}
                can_remove={() => !props.disabled}
                on_remove={({type, id}) => {
                    const {removed_user_ids, removed_group_ids} = props.chosen;
                    props.on_change({
                        ...props.chosen,
                        ...(type === "user"
                            ? {removed_user_ids: [...removed_user_ids, id]}
                            : {removed_group_ids: [...removed_group_ids, id]}),
                    });
                }}
                is_removed={({type, id}) =>
                    (type === "user"
                        ? props.chosen.removed_user_ids
                        : props.chosen.removed_group_ids
                    ).includes(id)
                }
                on_restore={({type, id}) => {
                    const without = (ids: number[]): number[] =>
                        ids.filter((removed_id) => removed_id !== id);
                    const {removed_user_ids, removed_group_ids} = props.chosen;
                    props.on_change({
                        ...props.chosen,
                        ...(type === "user"
                            ? {removed_user_ids: without(removed_user_ids)}
                            : {removed_group_ids: without(removed_group_ids)}),
                    });
                }}
            />
        </>
    );
}
