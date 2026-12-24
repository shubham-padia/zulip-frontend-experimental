// The input for the users and groups of a group setting, or of a
// group's members.

import type {JSX} from "@solidjs/web";
import {createMemo} from "solid-js";

import {MemberPillInput} from "../pills/member_pill_input.tsx";
import type {GroupPill, GroupPillSuggestion} from "../settings/group_pills.ts";
import {channel_suggestions} from "../settings/group_pills.ts";
import {use_help_url} from "../settings/sections/realm_section_shared.tsx";
import {use_app} from "../state/app_context.ts";
import {plain_users} from "../state/plain_state.ts";
import type {UserGroup} from "../state/types.ts";
import {$t_jsx} from "../t_jsx.tsx";
import {
    compare_added_members,
    compare_permission_holders,
    suggest_members,
} from "../typeahead/member_ranking.ts";

import type {MemberSelection} from "./browse_groups.ts";
import {replace_group_with_members} from "./browse_groups.ts";

// What an input with allow_channels takes, as the web app's
// add_members_form.hbs.
export function AddMembersHint(): JSX.Element {
    const help_url = use_help_url();
    const link =
        (article: string) =>
        (children: JSX.Element): JSX.Element => (
            <a href={help_url(article)} target="_blank" rel="noopener noreferrer">
                {children}
            </a>
        );
    return $t_jsx(
        {
            defaultMessage:
                "You can add members by name or email address. Enter a <z-user-roles-link>user role</z-user-roles-link>, <z-user-groups-link>user group</z-user-groups-link>, or <z-channel-link>#channel</z-channel-link> to add multiple users at once.",
        },
        {
            "z-user-roles-link": link("user-roles"),
            "z-user-groups-link": link("user-groups"),
            "z-channel-link": link("introduction-to-channels"),
        },
    );
}

export function GroupMemberInput(props: {
    selection: MemberSelection;
    on_change: (selection: MemberSelection) => void;
    // The groups that may be added, and whether users may be.
    groups: readonly UserGroup[];
    allow_users?: boolean;
    // Whether the pills are who has a permission, for which Zulip
    // suggests roles first.
    for_permission?: boolean;
    // The group whose permission it is, to suggest its members before
    // other people.
    permission_group?: UserGroup | undefined;
    // Whether "#" offers channels, to add their subscribers.
    allow_channels?: boolean;
    // Whether a group can be replaced by its members, to add those
    // rather than the group.
    allow_expand?: boolean;
    // Users that are chosen already, but shown elsewhere.
    excluded_user_ids?: readonly number[];
    // Whether the input has text that is not a pill yet, which keeps
    // the form from being submitted.
    on_text_change?: (has_text: boolean) => void;
    placeholder: string;
    label: string;
    disabled?: boolean;
    // What Enter does once something is chosen.
    on_submit?: () => void;
    id?: string;
    class?: string;
    placement?: "above" | "below";
}): JSX.Element {
    const {state} = use_app();

    const channel_ids = (): number[] => props.selection.channel_ids ?? [];

    function get_suggestions(query: string): GroupPillSuggestion[] {
        if (props.allow_channels === true && query.trimStart().startsWith("#")) {
            return channel_suggestions(query, state, new Set(channel_ids()));
        }
        return suggest_members({
            query,
            groups: props.groups.filter((group) => !props.selection.group_ids.includes(group.id)),
            users:
                props.allow_users === false
                    ? []
                    : Object.values(plain_users(state)).filter(
                          (user) =>
                              user.is_active &&
                              !props.selection.user_ids.includes(user.user_id) &&
                              props.excluded_user_ids?.includes(user.user_id) !== true,
                      ),
            compare:
                props.for_permission === true
                    ? (a, b) => compare_permission_holders(a, b, props.permission_group)
                    : (a, b) => compare_added_members(a, b, false),
        });
    }

    const pills = createMemo((): GroupPill[] => [
        ...props.selection.user_ids.map((user_id): GroupPill => ({type: "user", user_id})),
        ...props.selection.group_ids.map((group_id): GroupPill => ({type: "user_group", group_id})),
        ...channel_ids().map((channel_id): GroupPill => ({type: "channel", channel_id})),
    ]);

    function change_pills(next: GroupPill[]): void {
        const selection: MemberSelection = {user_ids: [], group_ids: []};
        const chosen_channel_ids: number[] = [];
        for (const pill of next) {
            switch (pill.type) {
                case "user":
                    selection.user_ids.push(pill.user_id);
                    break;
                case "user_group":
                    selection.group_ids.push(pill.group_id);
                    break;
                case "channel":
                    chosen_channel_ids.push(pill.channel_id);
                    break;
            }
        }
        props.on_change({
            ...selection,
            ...(props.allow_channels === true && {channel_ids: chosen_channel_ids}),
        });
    }

    return (
        <MemberPillInput
            class={props.class}
            pills={pills()}
            on_change={change_pills}
            suggest={get_suggestions}
            on_expand={
                props.allow_expand === true
                    ? (group_id) => {
                          props.on_change(
                              replace_group_with_members(state, props.selection, group_id),
                          );
                      }
                    : undefined
            }
            on_text_change={props.on_text_change}
            on_submit={props.on_submit}
            placeholder={props.placeholder}
            label={props.label}
            disabled={props.disabled}
            id={props.id}
            placement={props.placement}
        />
    );
}
