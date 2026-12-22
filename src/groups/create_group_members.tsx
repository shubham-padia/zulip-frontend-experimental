// The second step of creating a group, choosing its members, as
// zulip/zulip's user_group_create_members.ts (Apache-2.0): an input of
// users, groups and channels to add, and a preview of the members.

import type {JSX} from "@solidjs/web";
import {Show, createMemo, createSignal} from "solid-js";

import {$t} from "../i18n.ts";
import {MemberTable} from "../member_table/member_table.tsx";
import {load_subscribers_of_channels, loaded_subscriber_ids} from "../settings/group_pills.ts";
import {SettingsFilterInput} from "../settings/settings_controls.tsx";
import {use_app} from "../state/app_context.ts";

import type {MemberSelection} from "./browse_groups.ts";
import {can_be_subgroup, get_tab_groups, replace_group_with_members} from "./browse_groups.ts";
import {AddMembersHint, MemberPillInput} from "./member_pill_input.tsx";

export function CreateGroupMembers(props: {
    input_id: string;
    members: MemberSelection;
    on_change: (members: MemberSelection) => void;
    on_text_change: (has_text: boolean) => void;
}): JSX.Element {
    const {state, actions} = use_app();
    const [filter, set_filter] = createSignal("");
    const [failure, set_failure] = createSignal<string>();
    const subgroup_candidates = createMemo(() =>
        [...get_tab_groups(state, "roles"), ...get_tab_groups(state, "all")].filter(
            (group) =>
                !props.members.group_ids.includes(group.id) &&
                can_be_subgroup(state, group, undefined),
        ),
    );

    function add_users(user_ids: readonly number[]): void {
        const {members} = props;
        props.on_change({
            user_ids: [
                ...new Set([
                    ...members.user_ids,
                    ...user_ids.filter((user_id) => state.users[user_id]?.is_active === true),
                ]),
            ],
            group_ids: members.group_ids,
        });
    }

    async function add_channel(channel_id: number): Promise<void> {
        const failed_channel = await load_subscribers_of_channels([channel_id], state, actions);
        if (failed_channel === undefined) {
            add_users(loaded_subscriber_ids(channel_id, state));
        } else {
            set_failure(
                $t(
                    {defaultMessage: "Failed to fetch subscribers of #{channel_name}."},
                    {channel_name: failed_channel},
                ),
            );
        }
    }

    // As in the web app, a pill moves to the preview at once, so the
    // input holds only what is being typed.
    function add({user_ids, group_ids, channel_ids = []}: MemberSelection): void {
        set_failure(undefined);
        if (user_ids.length > 0) {
            add_users(user_ids);
        }
        if (group_ids.length > 0) {
            props.on_change({
                user_ids: props.members.user_ids,
                group_ids: [...props.members.group_ids, ...group_ids],
            });
        }
        for (const channel_id of channel_ids) {
            void add_channel(channel_id);
        }
    }

    return (
        <>
            <div class="create-channel-field">
                <label class="create-channel-label" for={props.input_id}>
                    {$t({defaultMessage: "Choose members"})}
                </label>
                <MemberPillInput
                    id={props.input_id}
                    selection={{user_ids: [], group_ids: []}}
                    excluded_user_ids={props.members.user_ids}
                    on_change={add}
                    on_text_change={props.on_text_change}
                    groups={subgroup_candidates()}
                    allow_channels
                    placeholder={$t({
                        defaultMessage:
                            "Add users or groups. Use #channelname to add all subscribers.",
                    })}
                    label={$t({defaultMessage: "Members"})}
                />
                <p class="create-channel-hint">
                    <AddMembersHint />
                </p>
                <Show when={failure()}>
                    {(message) => (
                        <p class="create-channel-error" role="alert">
                            {message()}
                        </p>
                    )}
                </Show>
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
                group_ids={props.members.group_ids}
                user_ids={props.members.user_ids}
                filter={filter()}
                empty_message={$t({defaultMessage: "This group has no members."})}
                no_match_message={$t({
                    defaultMessage: "No group members match your current filter.",
                })}
                remove_label={$t({defaultMessage: "Remove"})}
                remove_member_label={(name) => $t({defaultMessage: "Remove {name}"}, {name})}
                on_expand={(group_id) => {
                    props.on_change(replace_group_with_members(state, props.members, group_id));
                }}
                can_remove={() => true}
                on_remove={(member) => {
                    const {user_ids, group_ids} = props.members;
                    props.on_change(
                        member.type === "user"
                            ? {user_ids: user_ids.filter((id) => id !== member.id), group_ids}
                            : {user_ids, group_ids: group_ids.filter((id) => id !== member.id)},
                    );
                }}
            />
        </>
    );
}
