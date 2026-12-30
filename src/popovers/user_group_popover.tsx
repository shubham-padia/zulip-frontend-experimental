// A user group's popover, as zulip/zulip's user_group_popover.ts and
// user_group_info_popover.hbs (Apache-2.0): what the group is, who is in
// it, and buttons to write to all of them. It opens from a mention in
// a message, a pill, or a list of groups.

import "./user_card.css";
import "./user_group_popover.css";
import "../controls/text_link.css";

import type {JSX} from "@solidjs/web";
import {For, Show, createEffect, createMemo} from "solid-js";

import {reply_mentioning} from "../compose/compose_reply.ts";
import {compose_controller} from "../compose/compose_state.ts";
import {check_dm_permissions_and_get_error_string} from "../compose/compose_validate.ts";
import {add_dm_recipient} from "../compose/dm_recipients.ts";
import {IconButtonLink} from "../controls/icon_button.tsx";
import {PresenceDot} from "../controls/presence_dot.tsx";
import {copy_text} from "../copy_text.ts";
import {group_edit_url} from "../groups/groups_route.ts";
import {$t, intl} from "../i18n.ts";
import {AtSignIcon, GearIcon, SendDirectMessageIcon, UserGroupIcon} from "../icons.tsx";
import {isolated_name} from "../layout/page_direction.ts";
import {first_names} from "../pills/first_names.ts";
import {TaggedText, tag_marker} from "../settings/controls/settings_list.tsx";
import {use_app} from "../state/app_context.ts";
import {is_current_user_guest} from "../state/permissions.ts";
import {plain_user_groups, plain_users} from "../state/plain_state.ts";
import {presence_status} from "../state/presence.ts";
import type {AppState, Message, User, UserGroup} from "../state/types.ts";
import {
    get_display_group_name,
    get_recursive_group_members,
    is_group_larger_than,
    is_user_group_mention_disallowed,
} from "../state/user_groups.ts";
import {MAX_GROUP_SIZE_FOR_DM} from "../typeahead/person_suggestions.ts";
import {UserPicture} from "../user_picture/user_picture.tsx";
import {strcmp} from "../util.ts";

import type {PopoverFrame} from "./popover.tsx";
import {Popover, PopoverMenuItem} from "./popover.tsx";
import {start_direct_message} from "./start_direct_message.ts";

// Pictures and names of this many members fit on a line. With more
// members, the last place goes to how many are hidden.
const MAX_SHOWN_MEMBERS = 6;

export type GroupCardMembers = {
    // Each by name, with the current user at the end.
    shown: User[];
    hidden_count: number;
    // Everyone in the group, through subgroups too.
    members_count: number;
    includes_current_user: boolean;
    // Whether a system group has bots, which have a page of their own.
    has_bots: boolean;
};

export function group_card_members(
    group: UserGroup,
    state: Pick<AppState, "users" | "user_groups" | "current_user_id">,
): GroupCardMembers {
    const member_ids = get_recursive_group_members(group, state);
    const active_ids = [...member_ids].filter(
        // Some guests do not see everyone.
        (user_id) => state.users[user_id]?.is_active !== false,
    );
    const others = active_ids
        .filter((user_id) => user_id !== state.current_user_id)
        .flatMap((user_id) => state.users[user_id] ?? [])
        .toSorted((a, b) => strcmp(a.full_name, b.full_name));
    const current_user = member_ids.has(state.current_user_id)
        ? state.users[state.current_user_id]
        : undefined;
    const people = [...others, ...(current_user === undefined ? [] : [current_user])];
    const shown =
        active_ids.length > MAX_SHOWN_MEMBERS ? people.slice(0, MAX_SHOWN_MEMBERS - 1) : people;
    return {
        shown,
        hidden_count: active_ids.length - shown.length,
        members_count: active_ids.length,
        includes_current_user: current_user !== undefined,
        has_bots: group.is_system_group && people.some((user) => user.is_bot),
    };
}

// Whom a direct message to the group goes to, or undefined where the
// user can't send one. As the web app's suggestions for the
// recipients, not to larger groups, nor to one with people the user
// may not see.
export function group_message_recipient_ids(
    group: UserGroup,
    state: Pick<
        AppState,
        | "users"
        | "user_groups"
        | "current_user_id"
        | "realm"
        | "recent_dm_conversations"
        | "narrows"
    >,
): number[] | undefined {
    if (group.deactivated || is_group_larger_than(group, MAX_GROUP_SIZE_FOR_DM, state)) {
        return undefined;
    }
    if (
        [...get_recursive_group_members(group, state)].some(
            (user_id) => state.users[user_id] === undefined,
        )
    ) {
        return undefined;
    }
    const user_ids = add_dm_recipient([], {type: "user_group", group}, state);
    return user_ids.length === 0 ||
        check_dm_permissions_and_get_error_string(user_ids, state) !== undefined
        ? undefined
        : user_ids;
}

// How many of the members are not shown, as a link to all of them: for
// a system group, as in the web app, to the organization's users.
function HiddenMembersLink(props: {group: UserGroup; count: number}): JSX.Element {
    const label = (): string =>
        props.group.is_system_group
            ? $t({defaultMessage: "View all users"})
            : $t({defaultMessage: "View all members"});
    return (
        <a
            class="user-group-popover-hidden-count"
            href={
                props.group.is_system_group
                    ? "#organization/users"
                    : group_edit_url(props.group, "members")
            }
            aria-label={label()}
            data-tooltip={label()}
        >
            {$t({defaultMessage: "+{count, number}"}, {count: props.count})}
        </a>
    );
}

// Between a tagged link's URL and its text.
const link_separator = "\u{2}";

function UsersAndBotsLinks(): JSX.Element {
    return (
        <p class="user-group-popover-text user-group-popover-subgroups">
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
                        <a class="text-link text-link-strong" href={href}>
                            {label}
                        </a>
                    );
                }}
            />
        </p>
    );
}

function MemberPicture(props: {user: User}): JSX.Element {
    const {state} = use_app();
    return (
        <span
            class={["user-group-popover-picture", {"presence-holder": !props.user.is_bot}]}
            data-tooltip={props.user.full_name}
        >
            <UserPicture
                class="user-group-popover-picture-image"
                user_id={props.user.user_id}
                label={props.user.full_name}
            />
            <Show when={!props.user.is_bot}>
                <PresenceDot status={presence_status(state, props.user.user_id)} />
            </Show>
        </span>
    );
}

export function UserGroupPopover(
    props: PopoverFrame & {
        group_id: number;
        // The message that the card opened from, if any.
        message_id?: number | undefined;
    },
): JSX.Element {
    const {state} = use_app();
    const group = createMemo(() => state.user_groups[props.group_id]);
    const members = createMemo((): GroupCardMembers | undefined => {
        const user_groups = plain_user_groups(state);
        const plain_group = user_groups[props.group_id];
        return plain_group === undefined
            ? undefined
            : group_card_members(plain_group, {
                  users: plain_users(state),
                  user_groups,
                  current_user_id: state.current_user_id,
              });
    });
    // As the web app, a group the client does not know, such as one
    // deleted, has no popover: one open closes when its group goes.
    createEffect(group, (shown_group) => {
        if (shown_group === undefined) {
            props.on_close("outside");
        }
    });
    return (
        <Show when={group()}>
            {(shown_group) => (
                <Popover
                    anchor={props.anchor}
                    placement={props.placement}
                    label={get_display_group_name(shown_group().name)}
                    role="dialog"
                    class="user-group-popover"
                    on_close={props.on_close}
                >
                    <Show when={members()}>
                        {(shown_members) => (
                            <>
                                <GroupCardHeader group={shown_group()} members={shown_members()} />
                                <GroupCardMembersRow
                                    group={shown_group()}
                                    members={shown_members()}
                                />
                            </>
                        )}
                    </Show>
                    <Show when={!state.is_spectator}>
                        <GroupCardActions group={shown_group()} message_id={props.message_id} />
                    </Show>
                </Popover>
            )}
        </Show>
    );
}

function GroupCardHeader(props: {group: UserGroup; members: GroupCardMembers}): JSX.Element {
    const {state} = use_app();
    const count_text = (): string => {
        const {members_count, includes_current_user} = props.members;
        if (members_count === 0) {
            return $t({defaultMessage: "This group has no members."});
        }
        return includes_current_user
            ? $t(
                  {
                      defaultMessage:
                          "{members_count, plural, =1 {Only you} other {# members, including you}}",
                  },
                  {members_count},
              )
            : $t(
                  {
                      defaultMessage: "{members_count, plural, =1 {1 member} other {# members}}",
                  },
                  {members_count},
              );
    };
    return (
        <>
            <div class="user-group-popover-header">
                <span class="user-group-popover-icon-container">
                    <UserGroupIcon class="user-group-popover-icon" />
                </span>
                <div class="user-group-popover-header-text">
                    <div dir="auto" class="user-group-popover-name">
                        {get_display_group_name(props.group.name)}
                    </div>
                    <div class="user-group-popover-count">{count_text()}</div>
                </div>
                <Show when={!is_current_user_guest(state)}>
                    <IconButtonLink
                        class="user-group-popover-settings"
                        icon={GearIcon}
                        label={$t({defaultMessage: "Group settings"})}
                        href={group_edit_url(props.group, "general")}
                    />
                </Show>
            </div>
            <Show when={props.group.deactivated}>
                <p class="user-group-popover-text user-group-popover-deactivated">
                    {$t({defaultMessage: "This group has been deactivated."})}
                </p>
            </Show>
            <Show when={props.group.description}>
                {(description) => (
                    <p dir="auto" class="user-group-popover-text user-group-popover-description">
                        {description()}
                    </p>
                )}
            </Show>
        </>
    );
}

function GroupCardMembersRow(props: {group: UserGroup; members: GroupCardMembers}): JSX.Element {
    const {state} = use_app();
    const names_text = createMemo(() => {
        const {shown, hidden_count} = props.members;
        const others = shown.filter((user) => user.user_id !== state.current_user_id);
        return intl.formatList([
            ...first_names(others.map((user) => user.full_name)).map((name) => isolated_name(name)),
            ...(shown.length > others.length ? [$t({defaultMessage: "you"})] : []),
            ...(hidden_count > 0
                ? [$t({defaultMessage: "{count, number} more"}, {count: hidden_count})]
                : []),
        ]);
    });
    const subgroup_names = createMemo(() =>
        props.group.direct_subgroup_ids
            .flatMap((group_id) => state.user_groups[group_id] ?? [])
            .map((subgroup) => get_display_group_name(subgroup.name))
            .toSorted(strcmp)
            .map((name) => isolated_name(name)),
    );
    return (
        <>
            <Show when={props.members.members_count > 0}>
                <div class="user-group-popover-pictures">
                    <For each={props.members.shown} keyed={(user) => user.user_id}>
                        {(user) => <MemberPicture user={user()} />}
                    </For>
                    <Show when={props.members.hidden_count > 0}>
                        <HiddenMembersLink group={props.group} count={props.members.hidden_count} />
                    </Show>
                </div>
                {/* "Only you" stands above. */}
                <Show
                    when={props.members.members_count > 1 || !props.members.includes_current_user}
                >
                    <p class="user-group-popover-text user-group-popover-names">{names_text()}</p>
                </Show>
            </Show>
            <Show when={subgroup_names().length > 0}>
                <p class="user-group-popover-text user-group-popover-subgroups">
                    {$t(
                        {defaultMessage: "Groups in it: {group_names}"},
                        {group_names: intl.formatList(subgroup_names())},
                    )}
                </p>
            </Show>
            <Show when={props.members.has_bots}>
                <UsersAndBotsLinks />
            </Show>
        </>
    );
}

function GroupCardActions(props: {group: UserGroup; message_id: number | undefined}): JSX.Element {
    const {state} = use_app();
    const recipient_ids = createMemo(() => group_message_recipient_ids(props.group, state));
    const message = (): Message | undefined =>
        props.message_id === undefined ? undefined : state.messages[props.message_id];
    const can_mention = (): boolean =>
        !props.group.deactivated && !is_user_group_mention_disallowed(props.group.name, state);
    const mention = (): string => `@*${props.group.name}*`;
    return (
        <Show when={recipient_ids() !== undefined || can_mention()}>
            <div
                class="user-card-main-actions user-group-popover-actions"
                role="menu"
                aria-label={$t({defaultMessage: "Group actions"})}
            >
                <Show when={recipient_ids()}>
                    {(user_ids) => (
                        <PopoverMenuItem
                            class="user-card-main-action"
                            icon={SendDirectMessageIcon}
                            label={$t({defaultMessage: "Message all"})}
                            on_click={() => {
                                void start_direct_message(state, user_ids());
                            }}
                        />
                    )}
                </Show>
                <Show when={can_mention()}>
                    <Show
                        when={message()}
                        fallback={
                            <PopoverMenuItem
                                class="user-card-main-action"
                                icon={AtSignIcon}
                                label={$t({defaultMessage: "Copy mention"})}
                                full_name={$t({defaultMessage: "Copy mention syntax"})}
                                on_click={() => {
                                    void copy_text(mention());
                                }}
                            />
                        }
                    >
                        {(shown_message) => (
                            <PopoverMenuItem
                                class="user-card-main-action"
                                icon={AtSignIcon}
                                label={$t({defaultMessage: "Mention here"})}
                                on_click={() => {
                                    reply_mentioning({
                                        message: shown_message(),
                                        mention: mention(),
                                        state,
                                        compose: compose_controller(state),
                                    });
                                }}
                            />
                        )}
                    </Show>
                </Show>
            </div>
        </Show>
    );
}
