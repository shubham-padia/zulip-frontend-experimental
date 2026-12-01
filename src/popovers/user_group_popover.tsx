// A user group's popover, as zulip/zulip's user_group_popover.ts and
// user_group_info_popover.hbs (Apache-2.0), in the Frosted look of
// the user card. It opens from a group mention in a message.

import "./user_card.css";
import "./user_group_popover.css";

import type {JSX} from "@solidjs/web";
import {For, Show, createMemo} from "solid-js";

import {$t} from "../i18n.ts";
import {BotIcon, GearIcon, UserGroupIcon, UsersIcon} from "../icons.tsx";
import {encode_hash_component} from "../narrow_url.ts";
import {TaggedText, tag_marker} from "../settings/controls/settings_list.tsx";
import {use_app} from "../state/app_context.ts";
import {presence_status} from "../state/presence.ts";
import type {AppState, User, UserGroup} from "../state/types.ts";
import {get_recursive_group_members} from "../state/user_groups.ts";
import {get_display_group_name} from "../typeahead/people_ranking.ts";

import type {PopoverAnchor, PopoverCloseReason} from "./popover.tsx";
import {Popover, PopoverMenuItem} from "./popover.tsx";
import {show_popover_in_place} from "./popover_state.ts";
import type {PopoverPlacement} from "./popover_position.ts";

// As the web app, the popover lists at most this many subgroups and
// members.
export const MAX_ROWS_IN_POPOVER = 30;

// A section of the group's page in the groups overlay, such as
// "#groups/24/hamletcharacters/members", as the web app's
// hash_util.group_edit_url.
//
// A copy of group_edit_hash in src/groups/groups_route.ts, which the
// groups overlay adds; use that one once both are in.
export function group_edit_hash(
    group: {id: number; name: string},
    settings_tab: "general" | "members" | "permissions",
): string {
    return `#groups/${group.id}/${encode_hash_component(group.name)}/${settings_tab}`;
}

export type GroupPopoverRows = {
    subgroups: UserGroup[];
    members: User[];
    // How many subgroups and members the list leaves out.
    hidden_count: number;
    // Everyone in the group, through subgroups too.
    members_count: number;
    // Whether a system group has bots, which its "View all" link
    // then names.
    has_bots: boolean;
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
    const all_members = get_recursive_group_members(group, state);
    const shown_subgroups = subgroups.slice(0, MAX_ROWS_IN_POPOVER);
    const shown_members = members.slice(0, MAX_ROWS_IN_POPOVER - shown_subgroups.length);
    return {
        subgroups: shown_subgroups,
        members: shown_members,
        hidden_count:
            subgroups.length + members.length - shown_subgroups.length - shown_members.length,
        members_count: all_members.size,
        has_bots:
            group.is_system_group &&
            [...all_members].some((user_id) => {
                const user = state.users[user_id];
                return user?.is_active === true && user.is_bot;
            }),
    };
}

// The last row of a list cut at MAX_ROWS_IN_POPOVER, as the web
// app's: a link to the group's members, or for a system group, to
// the organization's users and bots.
function ViewAllLinks(props: {group: UserGroup; has_bots: boolean}): JSX.Element {
    return (
        <Show
            when={props.group.is_system_group}
            fallback={
                <a
                    class="popover-menu-item user-group-popover-link"
                    href={group_edit_hash(props.group, "members")}
                >
                    {$t({defaultMessage: "View all members"})}
                </a>
            }
        >
            <Show
                when={props.has_bots}
                fallback={
                    <a class="popover-menu-item user-group-popover-link" href="#organization/users">
                        {$t({defaultMessage: "View all users"})}
                    </a>
                }
            >
                <span class="user-group-popover-link-text">
                    <TaggedText
                        text={$t(
                            {
                                defaultMessage:
                                    "View all <z-link-users>users</z-link-users> and <z-link-bots>bots</z-link-bots>",
                            },
                            {
                                "z-link-users": (chunks) =>
                                    tag_marker(["#organization/users", link_separator, ...chunks]),
                                "z-link-bots": (chunks) =>
                                    tag_marker(["#organization/bots", link_separator, ...chunks]),
                            },
                        )}
                        render={(chunk) => {
                            const [href, label] = chunk.split(link_separator);
                            return (
                                <a class="user-group-popover-inline-link" href={href}>
                                    {label}
                                </a>
                            );
                        }}
                    />
                </span>
            </Show>
        </Show>
    );
}

// Between a tagged link's URL and its text.
const link_separator = "\u{2}";

export function UserGroupPopover(props: {
    group_id: number;
    anchor: PopoverAnchor;
    placement: PopoverPlacement;
    on_close: (reason: PopoverCloseReason) => void;
}): JSX.Element {
    const {state} = use_app();
    const is_guest = (): boolean => state.users[state.current_user_id]?.is_guest === true;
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
                                            <button
                                                type="button"
                                                class="user-group-popover-member-button"
                                                onClick={() => {
                                                    show_popover_in_place({
                                                        kind: "user_group",
                                                        group_id: subgroup.id,
                                                    });
                                                }}
                                            >
                                                <UserGroupIcon class="user-group-popover-member-icon" />
                                                <span class="user-group-popover-member-name">
                                                    {subgroup.name}
                                                </span>
                                            </button>
                                        </li>
                                    )}
                                </For>
                                <For each={rows().members}>
                                    {(member) => (
                                        <li class="user-group-popover-member">
                                            <button
                                                type="button"
                                                class="user-group-popover-member-button"
                                                onClick={() => {
                                                    show_popover_in_place({
                                                        kind: "user_card",
                                                        user_id: member.user_id,
                                                    });
                                                }}
                                            >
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
                                            </button>
                                        </li>
                                    )}
                                </For>
                                <Show when={rows().hidden_count > 0}>
                                    <li class="user-group-popover-member user-group-popover-view-all">
                                        <ViewAllLinks
                                            group={shown_group()}
                                            has_bots={rows().has_bots}
                                        />
                                    </li>
                                </Show>
                            </ul>
                        </Show>
                        <Show when={!is_guest()}>
                            <div
                                class="user-card-actions user-group-popover-actions"
                                role="menu"
                                aria-label={$t({defaultMessage: "Group actions"})}
                            >
                                <PopoverMenuItem
                                    icon={<GearIcon class="popover-menu-item-icon" />}
                                    label={$t({defaultMessage: "Group settings"})}
                                    href={group_edit_hash(shown_group(), "general")}
                                />
                            </div>
                        </Show>
                    </Popover>
                );
            }}
        </Show>
    );
}
