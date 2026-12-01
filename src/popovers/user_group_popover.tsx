// A user group's popover, as zulip/zulip's user_group_popover.ts and
// user_group_info_popover.hbs (Apache-2.0), in the Frosted look of
// the user card. It opens from a group mention in a message.

import "./user_card.css";
import "./user_group_popover.css";

import type {JSX} from "@solidjs/web";
import {For, Show, createMemo} from "solid-js";

import {$t} from "../i18n.ts";
import {BotIcon, UserGroupIcon, UsersIcon} from "../icons.tsx";
import {use_app} from "../state/app_context.ts";
import {presence_status} from "../state/presence.ts";
import type {AppState, User, UserGroup} from "../state/types.ts";
import {get_recursive_group_members} from "../state/user_groups.ts";
import {get_display_group_name} from "../typeahead/people_ranking.ts";

import type {PopoverAnchor, PopoverCloseReason} from "./popover.tsx";
import {Popover} from "./popover.tsx";
import type {PopoverPlacement} from "./popover_position.ts";

// As the web app, the popover lists at most this many subgroups and
// members.
export const MAX_ROWS_IN_POPOVER = 30;

export type GroupPopoverRows = {
    subgroups: UserGroup[];
    members: User[];
    // How many subgroups and members the list leaves out.
    hidden_count: number;
    // Everyone in the group, through subgroups too.
    members_count: number;
};

// The subgroups, then the active direct members, each by name, as
// the web app's popover lists them.
export function group_popover_rows(
    group: UserGroup,
    state: Pick<AppState, "users" | "user_groups">,
): GroupPopoverRows {
    const subgroups = group.direct_subgroup_ids
        .flatMap((id) => state.user_groups[id] ?? [])
        .map((subgroup) => ({...subgroup, name: get_display_group_name(subgroup.name)}))
        .toSorted((a, b) => a.name.localeCompare(b.name));
    const members = group.members
        .flatMap((id) => state.users[id] ?? [])
        .filter((user) => user.is_active)
        .toSorted((a, b) => a.full_name.localeCompare(b.full_name));
    const shown_subgroups = subgroups.slice(0, MAX_ROWS_IN_POPOVER);
    const shown_members = members.slice(0, MAX_ROWS_IN_POPOVER - shown_subgroups.length);
    return {
        subgroups: shown_subgroups,
        members: shown_members,
        hidden_count:
            subgroups.length + members.length - shown_subgroups.length - shown_members.length,
        members_count: get_recursive_group_members(group, state).size,
    };
}

export function UserGroupPopover(props: {
    group_id: number;
    anchor: PopoverAnchor;
    placement: PopoverPlacement;
    on_close: (reason: PopoverCloseReason) => void;
}): JSX.Element {
    const {state} = use_app();
    const group = createMemo(() => state.user_groups[props.group_id]);
    return (
        <Show when={group()}>
            {(shown_group) => {
                const rows = createMemo(() => group_popover_rows(shown_group(), state));
                const name = (): string => get_display_group_name(shown_group().name);
                return (
                    <Popover
                        anchor={props.anchor}
                        placement={props.placement}
                        label={name()}
                        role="dialog"
                        class="user-group-popover"
                        on_close={props.on_close}
                    >
                        <div class="user-group-popover-header">
                            <span class="user-group-popover-icon-container">
                                <UserGroupIcon class="user-group-popover-icon" />
                            </span>
                            <div class="user-group-popover-header-text">
                                <div class="user-group-popover-name">{name()}</div>
                                <Show when={shown_group().description}>
                                    {(description) => (
                                        <div class="user-group-popover-description">
                                            {description()}
                                        </div>
                                    )}
                                </Show>
                            </div>
                        </div>
                        <div class="user-card-meta">
                            <Show when={rows().subgroups.length + rows().members.length > 0}>
                                <div class="user-card-meta-row user-group-popover-count">
                                    <UsersIcon class="user-card-meta-icon" />
                                    <span class="user-card-meta-text">
                                        {$t(
                                            {
                                                defaultMessage:
                                                    "{members_count, plural, =1 {1 member} other {# members}}",
                                            },
                                            {members_count: rows().members_count},
                                        )}
                                    </span>
                                </div>
                            </Show>
                            <Show when={shown_group().deactivated}>
                                <div class="user-card-meta-row user-card-deactivated">
                                    {$t({defaultMessage: "This group has been deactivated."})}
                                </div>
                            </Show>
                        </div>
                        <Show
                            when={rows().subgroups.length + rows().members.length > 0}
                            fallback={
                                <p class="user-group-popover-empty">
                                    {$t({defaultMessage: "This group has no members."})}
                                </p>
                            }
                        >
                            <ul
                                class="user-group-popover-members"
                                aria-label={$t({defaultMessage: "Members"})}
                            >
                                <For each={rows().subgroups}>
                                    {(subgroup) => (
                                        <li class="user-group-popover-member">
                                            <UserGroupIcon class="user-group-popover-member-icon" />
                                            <span class="user-group-popover-member-name">
                                                {subgroup.name}
                                            </span>
                                        </li>
                                    )}
                                </For>
                                <For each={rows().members}>
                                    {(member) => (
                                        <li class="user-group-popover-member">
                                            <Show
                                                when={member.is_bot}
                                                fallback={
                                                    <span
                                                        class={[
                                                            "user-card-presence-dot",
                                                            `user-card-presence-dot-${presence_status(state, member.user_id)}`,
                                                        ]}
                                                        aria-hidden="true"
                                                    />
                                                }
                                            >
                                                <BotIcon class="user-group-popover-member-icon" />
                                            </Show>
                                            <span class="user-group-popover-member-name">
                                                {member.full_name}
                                            </span>
                                        </li>
                                    )}
                                </For>
                                <Show when={rows().hidden_count > 0}>
                                    <li class="user-group-popover-member user-group-popover-more">
                                        {$t(
                                            {defaultMessage: "and {count} more"},
                                            {count: rows().hidden_count},
                                        )}
                                    </li>
                                </Show>
                            </ul>
                        </Show>
                    </Popover>
                );
            }}
        </Show>
    );
}
