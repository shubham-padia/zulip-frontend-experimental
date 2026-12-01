// A pill for each user and group, and an input that suggests more,
// as the web app's pill inputs for group members and group settings
// (user_group_picker_pill.ts and group_setting_pill.ts). Backspace in
// the empty input removes the last pill.

import type {JSX} from "@solidjs/web";
import {For, Show, createMemo, createSignal, createUniqueId} from "solid-js";

import {$t} from "../i18n.ts";
import {CloseIcon, UserGroupIcon} from "../icons.tsx";
import {use_app} from "../state/app_context.ts";
import type {User, UserGroup} from "../state/types.ts";
import type {GroupItem, UserItem} from "../typeahead/people_ranking.ts";
import {get_display_group_name} from "../typeahead/people_ranking.ts";
import {PersonTypeaheadItem, user_avatar_url} from "../typeahead/person_typeahead_item.tsx";
import {
    TypeaheadList,
    create_typeahead_navigation,
    typeahead_option_id,
} from "../typeahead/typeahead_list.tsx";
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
}): JSX.Element {
    const {state} = use_app();
    const list_id = createUniqueId();
    const [query, set_query] = createSignal("");
    let input: HTMLInputElement | undefined;

    const suggestions = createMemo((): Suggestion[] => {
        const text = clean_query_lowercase(query().trim());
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
                                      user.delivery_email ?? user.email,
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
    });
    const navigation = create_typeahead_navigation(suggestions);
    const shown = (): boolean => suggestions().length > 0;

    function choose(item: Suggestion): void {
        const {user_ids, group_ids} = props.selection;
        props.on_change(
            item.type === "user"
                ? {user_ids: [...user_ids, item.user.user_id], group_ids}
                : {user_ids, group_ids: [...group_ids, item.group.id]},
        );
        set_query("");
        input!.value = "";
        input!.focus();
    }

    function remove_user(user_id: number): void {
        props.on_change({
            user_ids: props.selection.user_ids.filter((id) => id !== user_id),
            group_ids: props.selection.group_ids,
        });
    }

    function remove_group(group_id: number): void {
        props.on_change({
            user_ids: props.selection.user_ids,
            group_ids: props.selection.group_ids.filter((id) => id !== group_id),
        });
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

    function on_keydown(event: KeyboardEvent): void {
        if (shown()) {
            const action = navigation.handle_key(event);
            if (action !== undefined) {
                event.preventDefault();
                if (action === "select") {
                    choose(suggestions()[navigation.active_index()]!);
                } else if (action === "close") {
                    // Esc closes the suggestions, not the dialog.
                    event.stopPropagation();
                    set_query("");
                    input!.value = "";
                }
                return;
            }
        }
        if (event.key === "Enter") {
            // Only a suggestion makes a pill; Enter does not submit
            // the form around the input.
            event.preventDefault();
            return;
        }
        if (event.key === "Backspace" && input!.value === "") {
            const {user_ids, group_ids} = props.selection;
            const last_group = group_ids.at(-1);
            const last_user = user_ids.at(-1);
            if (last_group !== undefined) {
                remove_group(last_group);
            } else if (last_user !== undefined) {
                remove_user(last_user);
            }
        }
    }

    function RemoveButton(button_props: {name: string; on_remove: () => void}): JSX.Element {
        return (
            <Show when={props.disabled !== true}>
                <button
                    type="button"
                    class="member-pill-remove"
                    aria-label={$t({defaultMessage: "Remove {name}"}, {name: button_props.name})}
                    onClick={() => {
                        button_props.on_remove();
                    }}
                >
                    <CloseIcon class="member-pill-remove-icon" />
                </button>
            </Show>
        );
    }

    return (
        <div
            class={["member-pill-field", {"member-pill-field-disabled": props.disabled === true}]}
            onClick={(event) => {
                if (event.target === event.currentTarget) {
                    input?.focus();
                }
            }}
        >
            <span class="member-pills" role="list" aria-label={props.label}>
                <For each={props.selection.user_ids}>
                    {(user_id) => (
                        <span class="member-pill" role="listitem" data-user-id={user_id}>
                            <img
                                class="member-pill-image"
                                src={
                                    state.users[user_id] === undefined
                                        ? `/avatar/${user_id}`
                                        : user_avatar_url(state.users[user_id])
                                }
                                alt=""
                            />
                            <span class="member-pill-name">{user_name(user_id)}</span>
                            <RemoveButton
                                name={user_name(user_id)}
                                on_remove={() => {
                                    remove_user(user_id);
                                }}
                            />
                        </span>
                    )}
                </For>
                <For each={props.selection.group_ids}>
                    {(group_id) => (
                        <span
                            class="member-pill member-pill-group"
                            role="listitem"
                            data-group-id={group_id}
                        >
                            <UserGroupIcon class="member-pill-icon" />
                            <span class="member-pill-name">{group_name(group_id)}</span>
                            <RemoveButton
                                name={group_name(group_id)}
                                on_remove={() => {
                                    remove_group(group_id);
                                }}
                            />
                        </span>
                    )}
                </For>
            </span>
            <TypeaheadList
                id={list_id}
                label={$t({defaultMessage: "Users and groups"})}
                items={suggestions()}
                navigation={navigation}
                on_select={choose}
                placement="below"
                render_item={(item) => <PersonTypeaheadItem item={item} is_dm={false} />}
            />
            <Show when={props.disabled !== true}>
                <input
                    ref={(element) => {
                        input = element;
                    }}
                    id={props.id}
                    class="member-pill-input"
                    type="text"
                    autocomplete="off"
                    spellcheck={false}
                    placeholder={
                        props.selection.user_ids.length + props.selection.group_ids.length === 0
                            ? props.placeholder
                            : ""
                    }
                    aria-label={props.placeholder}
                    role="combobox"
                    aria-autocomplete="list"
                    aria-expanded={shown() ? "true" : "false"}
                    aria-controls={list_id}
                    aria-activedescendant={
                        shown()
                            ? typeahead_option_id(list_id, navigation.active_index())
                            : undefined
                    }
                    onInput={(event) => {
                        set_query(event.currentTarget.value);
                    }}
                    onKeyDown={on_keydown}
                    onBlur={() => {
                        set_query("");
                    }}
                />
            </Show>
        </div>
    );
}
