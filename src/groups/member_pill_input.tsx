// A pill for each user and group, and an input that suggests more,
// as the web app's pill inputs for group members and group settings
// (user_group_picker_pill.ts and group_setting_pill.ts). A group's
// pill tells how many users it has.

import type {JSX} from "@solidjs/web";
import {createMemo, onSettled} from "solid-js";

import {$t} from "../i18n.ts";
import {ChannelIcon, UserGroupIcon} from "../icons.tsx";
import {visible_email} from "../people.ts";
import type {Pill} from "../pills/pill_input.tsx";
import {PillInput} from "../pills/pill_input.tsx";
import {rich_t} from "../settings/controls/rich_message.tsx";
import type {ChannelItem} from "../settings/group_pills.ts";
import {channel_suggestions} from "../settings/group_pills.ts";
import {group_member_count} from "../settings/realm_settings_data.ts";
import {use_help_url} from "../settings/sections/realm_section_shared.tsx";
import {use_app} from "../state/app_context.ts";
import type {User, UserGroup} from "../state/types.ts";
import type {GroupItem, UserItem} from "../typeahead/people_ranking.ts";
import {get_display_group_name} from "../typeahead/people_ranking.ts";
import {PersonTypeaheadItem, user_avatar_url} from "../typeahead/person_typeahead_item.tsx";
import {clean_query_lowercase, query_matches_string_in_order} from "../typeahead/typeahead.ts";

import type {MemberSelection} from "./browse_groups.ts";
import {has_direct_members, replace_group_with_members} from "./browse_groups.ts";

// As many suggestions as the web app's pill typeaheads show.
const max_suggestions = 8;

type Suggestion = UserItem | GroupItem | ChannelItem;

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
    return rich_t(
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

export function MemberPillInput(props: {
    selection: MemberSelection;
    on_change: (selection: MemberSelection) => void;
    // The groups that may be added, and whether users may be.
    groups: readonly UserGroup[];
    allow_users?: boolean;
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
    id?: string;
    placement?: "above" | "below";
}): JSX.Element {
    const {state} = use_app();

    onSettled(() => () => {
        props.on_text_change?.(false);
    });

    const channel_ids = (): number[] => props.selection.channel_ids ?? [];

    function get_suggestions(query: string): Suggestion[] {
        if (props.allow_channels === true && query.trimStart().startsWith("#")) {
            return channel_suggestions(query, state, new Set(channel_ids()));
        }
        const text = clean_query_lowercase(query.trim());
        if (text === "") {
            return [];
        }
        const users: Suggestion[] =
            props.allow_users === false
                ? []
                : Object.values(state.users)
                      .filter(
                          (user: User) =>
                              user.is_active &&
                              !props.selection.user_ids.includes(user.user_id) &&
                              props.excluded_user_ids?.includes(user.user_id) !== true &&
                              (query_matches_string_in_order(text, user.full_name, " ", true) ||
                                  query_matches_string_in_order(
                                      text,
                                      visible_email(user),
                                      "@",
                                      false,
                                  )),
                      )
                      .toSorted((a, b) => a.full_name.localeCompare(b.full_name))
                      .map((user) => ({type: "user", user}));
        const groups: Suggestion[] = props.groups
            .filter(
                (group) =>
                    !props.selection.group_ids.includes(group.id) &&
                    query_matches_string_in_order(
                        text,
                        get_display_group_name(group.name),
                        " ",
                        true,
                    ),
            )
            .map((group) => ({type: "user_group", group}));
        return [...users, ...groups].slice(0, max_suggestions);
    }

    function choose(item: Suggestion): void {
        const {user_ids, group_ids} = props.selection;
        switch (item.type) {
            case "user":
                props.on_change({
                    ...props.selection,
                    user_ids: [...user_ids, item.user.user_id],
                });
                break;
            case "user_group":
                props.on_change({...props.selection, group_ids: [...group_ids, item.group.id]});
                break;
            case "channel":
                props.on_change({
                    ...props.selection,
                    channel_ids: [...channel_ids(), item.channel.stream_id],
                });
                break;
        }
    }

    function user_name(user_id: number): string {
        return state.users[user_id]?.full_name ?? $t({defaultMessage: "Unknown user"});
    }

    function group_name(group_id: number): string {
        const group = state.user_groups[group_id];
        return group === undefined
            ? $t({defaultMessage: "Unknown group"})
            : $t(
                  {defaultMessage: "{group_name} ({count})"},
                  {
                      group_name: get_display_group_name(group.name),
                      count: group_member_count(group, state),
                  },
              );
    }

    const pills = createMemo((): Pill[] => [
        ...props.selection.user_ids.map((user_id): Pill => ({
            key: `user:${user_id}`,
            name: user_name(user_id),
            data: {"data-user-id": String(user_id)},
            card: {kind: "user_card", user_id},
            image: () => (
                <img
                    class="member-pill-image"
                    src={
                        state.users[user_id] === undefined
                            ? `/avatar/${user_id}`
                            : user_avatar_url(state.users[user_id])
                    }
                    alt=""
                />
            ),
        })),
        ...props.selection.group_ids.map((group_id): Pill => ({
            key: `group:${group_id}`,
            name: group_name(group_id),
            text: get_display_group_name(state.user_groups[group_id]?.name ?? ""),
            class: "member-pill-group",
            data: {"data-group-id": String(group_id)},
            card: {kind: "user_group", group_id},
            image: () => <UserGroupIcon class="member-pill-icon" />,
            expandable:
                props.allow_expand === true && has_direct_members(state.user_groups[group_id]),
        })),
        ...channel_ids().flatMap((channel_id): Pill[] => {
            const channel = state.channels[channel_id];
            return channel === undefined
                ? []
                : [
                      {
                          key: `channel:${channel_id}`,
                          name: channel.name,
                          data: {"data-channel-id": String(channel_id)},
                          card: {kind: "channel_card", channel_id},
                          image: () => <ChannelIcon class="member-pill-icon" channel={channel} />,
                      },
                  ];
        }),
    ]);

    function expand(index: number): void {
        const key = pills()[index]?.key;
        const group_id = props.selection.group_ids.find((id) => `group:${id}` === key);
        if (group_id !== undefined) {
            props.on_change(replace_group_with_members(state, props.selection, group_id));
        }
    }

    function remove(index: number): void {
        const key = pills()[index]?.key;
        const {user_ids, group_ids} = props.selection;
        props.on_change({
            user_ids: user_ids.filter((user_id) => `user:${user_id}` !== key),
            group_ids: group_ids.filter((group_id) => `group:${group_id}` !== key),
            ...(props.selection.channel_ids !== undefined && {
                channel_ids: channel_ids().filter((channel_id) => `channel:${channel_id}` !== key),
            }),
        });
    }

    return (
        <PillInput
            pills={pills()}
            on_remove={remove}
            on_expand={expand}
            get_suggestions={get_suggestions}
            on_choose={choose}
            on_text_change={(text) => {
                props.on_text_change?.(text.trim() !== "");
            }}
            render_suggestion={(item) =>
                item.type === "channel" ? (
                    <span class="member-pill-channel-item">
                        <ChannelIcon class="member-pill-icon" channel={item.channel} />
                        {item.channel.name}
                    </span>
                ) : (
                    <PersonTypeaheadItem item={item} is_dm={false} />
                )
            }
            suggestions_label={$t({defaultMessage: "Users and groups"})}
            placeholder={props.placeholder}
            label={props.label}
            disabled={props.disabled}
            id={props.id}
            placement={props.placement}
        />
    );
}
