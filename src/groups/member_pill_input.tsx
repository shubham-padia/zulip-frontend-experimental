// A pill for each user and group, and an input that suggests more,
// as the web app's pill inputs for group members and group settings
// (user_group_picker_pill.ts and group_setting_pill.ts). Backspace in
// the empty input removes the last pill.

import type {JSX} from "@solidjs/web";
import {createMemo} from "solid-js";

import {$t} from "../i18n.ts";
import {UserGroupIcon} from "../icons.tsx";
import {visible_email} from "../people.ts";
import type {Pill} from "../pills/pill_input.tsx";
import {PillInput} from "../pills/pill_input.tsx";
import {use_app} from "../state/app_context.ts";
import type {User, UserGroup} from "../state/types.ts";
import type {GroupItem, UserItem} from "../typeahead/people_ranking.ts";
import {get_display_group_name} from "../typeahead/people_ranking.ts";
import {PersonTypeaheadItem, user_avatar_url} from "../typeahead/person_typeahead_item.tsx";
import {clean_query_lowercase, query_matches_string_in_order} from "../typeahead/typeahead.ts";

import type {MemberSelection} from "./browse_groups.ts";

// As many suggestions as the web app's pill typeaheads show.
const max_suggestions = 8;

type Suggestion = UserItem | GroupItem;

export function MemberPillInput(props: {
    selection: MemberSelection;
    on_change: (selection: MemberSelection) => void;
    // The groups that may be added, and whether users may be.
    groups: readonly UserGroup[];
    allow_users?: boolean;
    placeholder: string;
    label: string;
    disabled?: boolean;
    id?: string;
    placement?: "above" | "below";
}): JSX.Element {
    const {state} = use_app();

    function get_suggestions(query: string): Suggestion[] {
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
        props.on_change(
            item.type === "user"
                ? {user_ids: [...user_ids, item.user.user_id], group_ids}
                : {user_ids, group_ids: [...group_ids, item.group.id]},
        );
    }

    function user_name(user_id: number): string {
        return state.users[user_id]?.full_name ?? $t({defaultMessage: "Unknown user"});
    }

    function group_name(group_id: number): string {
        const group = state.user_groups[group_id];
        return group === undefined
            ? $t({defaultMessage: "Unknown group"})
            : get_display_group_name(group.name);
    }

    const pills = createMemo((): Pill[] => [
        ...props.selection.user_ids.map((user_id) => ({
            key: `user:${user_id}`,
            name: user_name(user_id),
            data: {"data-user-id": String(user_id)},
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
        ...props.selection.group_ids.map((group_id) => ({
            key: `group:${group_id}`,
            name: group_name(group_id),
            class: "member-pill-group",
            data: {"data-group-id": String(group_id)},
            image: () => <UserGroupIcon class="member-pill-icon" />,
        })),
    ]);

    // Removes the pill at the index, as pills() lists them: users,
    // then groups.
    function remove(index: number): void {
        const {user_ids, group_ids} = props.selection;
        props.on_change(
            index < user_ids.length
                ? {user_ids: user_ids.filter((_, i) => i !== index), group_ids}
                : {
                      user_ids,
                      group_ids: group_ids.filter((_, i) => i !== index - user_ids.length),
                  },
        );
    }

    return (
        <PillInput
            pills={pills()}
            on_remove={remove}
            get_suggestions={get_suggestions}
            on_choose={choose}
            render_suggestion={(item) => <PersonTypeaheadItem item={item} is_dm={false} />}
            suggestions_label={$t({defaultMessage: "Users and groups"})}
            placeholder={props.placeholder}
            label={props.label}
            disabled={props.disabled}
            id={props.id}
            placement={props.placement}
        />
    );
}
