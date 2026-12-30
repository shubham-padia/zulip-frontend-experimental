// The list under a permission rule: every role, group and person that
// may have the permission, with a check mark at those that do, and a
// field that finds them. A click changes the rule at once, and the list
// stays open for more.

import "../channels/channel_tile.css";
import "../controls/filter_field.css";
import "./permission_chooser.css";

import type {JSX} from "@solidjs/web";
import {
    Match,
    Show,
    Switch,
    createMemo,
    createSignal,
    createUniqueId,
    onSettled,
    untrack,
} from "solid-js";

import type {GroupPermissionSettingConfig} from "../api/register.ts";
import {PersonLabel} from "../controls/person_label.tsx";
import {GroupTile} from "../groups/group_tile.tsx";
import {$t, intl} from "../i18n.ts";
import {CheckIcon, RoleIcon, SearchIcon} from "../icons.tsx";
import {items_from_text, text_after_paste} from "../pills/pill_text.ts";
import {is_sheet_mode} from "../popovers/popover_sheet.ts";
import type {GroupSettingSuggestionOptions} from "../settings/realm_settings_data.ts";
import {get_group_setting_suggestions} from "../settings/realm_settings_data.ts";
import {use_app} from "../state/app_context.ts";
import {get_group_setting_members} from "../state/group_setting_value.ts";
import {plain_user_groups, plain_users} from "../state/plain_state.ts";
import type {AppState, GroupSettingValue, UserGroup} from "../state/types.ts";
import {MatchedText} from "../typeahead/matched_text.tsx";
import {
    TypeaheadList,
    create_typeahead_navigation,
    typeahead_option_id,
} from "../typeahead/typeahead_list.tsx";
import {UserPicture} from "../user_picture/user_picture.tsx";

import type {PermissionChoice} from "./permission_holders.ts";
import {
    choice_key,
    choice_name,
    count_choice,
    is_chosen,
    is_needed,
    permission_choices,
    toggle_choice,
} from "./permission_holders.ts";

function ChoicePicture(props: {choice: PermissionChoice}): JSX.Element {
    return (
        <Switch
            fallback={
                <span class="channel-tile permission-chooser-picture permission-chooser-role">
                    <RoleIcon class="channel-tile-icon" />
                </span>
            }
        >
            <Match when={props.choice.type === "user" && props.choice.user}>
                {(user) => (
                    <UserPicture
                        class="permission-chooser-picture"
                        user_id={user().user_id}
                        loading="lazy"
                    />
                )}
            </Match>
            <Match when={props.choice.type === "user_group" && !props.choice.group.is_system_group}>
                <GroupTile class="permission-chooser-picture" />
            </Match>
        </Switch>
    );
}

function ChoiceRow(props: {
    choice: PermissionChoice;
    nobody_text: string;
    count: number | undefined;
    // Tells apart people of the same name.
    email: string | undefined;
}): JSX.Element {
    const name = (): string => {
        if (props.choice.type === "nobody") {
            return props.nobody_text;
        }
        return choice_name(props.choice);
    };
    return (
        <>
            <ChoicePicture choice={props.choice} />
            <span class="permission-chooser-text">
                <span dir="auto" class="permission-chooser-name">
                    <MatchedText text={name()} />
                </span>
                <Show when={props.choice.type === "user" && props.choice.user}>
                    {(user) => <PersonLabel person={user()} />}
                </Show>
                <Show when={props.email}>
                    {(email) => <span class="permission-chooser-email">{email()}</span>}
                </Show>
            </span>
            <Show when={props.count !== undefined}>
                <span class="permission-chooser-count">{intl.formatNumber(props.count ?? 0)}</span>
            </Show>
            <CheckIcon class="permission-chooser-check" />
        </>
    );
}

export function PermissionChooser(props: {
    value: GroupSettingValue;
    config: GroupPermissionSettingConfig;
    nobody_text: string;
    permission_group: UserGroup | undefined;
    // The width of the rule, in pixels.
    width: number;
    // Also gives the key of what was chosen.
    on_change: (value: GroupSettingValue, key: string) => void;
}): JSX.Element {
    const {state} = use_app();
    const list_id = createUniqueId();
    const plain_state = (): Pick<AppState, "users" | "user_groups"> => ({
        users: plain_users(state),
        user_groups: plain_user_groups(state),
    });
    const suggestion_options = (): GroupSettingSuggestionOptions => ({
        config: props.config,
        state: plain_state(),
        waiting_period_threshold: state.realm.realm_waiting_period_threshold,
        permission_group:
            props.permission_group === undefined
                ? undefined
                : plain_user_groups(state)[props.permission_group.id],
    });
    const [query, set_query] = createSignal("");
    // Not worked out again for a change of the setting, so that no row
    // moves under the pointer.
    const choices = createMemo(() =>
        permission_choices(query(), {
            ...suggestion_options(),
            value: untrack(() => props.value),
        }),
    );
    const members = createMemo(() => get_group_setting_members(props.value, state));
    const repeated_names = createMemo(() => {
        const names = new Set<string>();
        const repeated = new Set<string>();
        for (const choice of choices()) {
            if (choice.type === "user") {
                const name = choice.user.full_name;
                (names.has(name) ? repeated : names).add(name);
            }
        }
        return repeated;
    });
    // Enter picks nothing before something is typed or the arrow keys
    // are used, as it may be the Enter that opened the chooser.
    const navigation = create_typeahead_navigation(choices, () => (query() === "" ? -1 : 0));
    const active_option = (): string | undefined =>
        choices().length === 0 || navigation.active_index() < 0
            ? undefined
            : typeahead_option_id(list_id, navigation.active_index());
    // There are only a few roles.
    const has_search = (): boolean => !props.config.require_system_group;
    // A second Enter would take back what the first one did.
    let was_enter_used = false;
    let input: HTMLInputElement | undefined;
    let list: HTMLDivElement | undefined;

    onSettled(() => {
        // After the popover took the focus. On a phone, the keyboard
        // would cover the list.
        queueMicrotask(() => {
            if (!is_sheet_mode()) {
                (input ?? list)?.focus({preventScroll: true});
            }
        });
    });

    function choose(choice: PermissionChoice): void {
        if (!is_needed(choice, members(), props.config)) {
            props.on_change(toggle_choice(props.value, choice, state), choice_key(choice));
        }
        // What is typed next finds someone else. Without the focus, as on
        // a phone, the field would open the keyboard.
        if (document.activeElement === input) {
            input?.select();
        }
    }

    // Adds all that a pasted list names, and leaves the rest in the field.
    function paste_names(event: ClipboardEvent): void {
        const text = text_after_paste(event);
        if (text === undefined || !/[\n,]/.test(text)) {
            return;
        }
        const {items, rest} = items_from_text(
            text,
            (name) => get_group_setting_suggestions(name, suggestion_options()),
            (user_id) => state.users[user_id]?.full_name,
        );
        const added = items.filter((item) => !is_chosen(item, members()));
        const last = added.at(-1);
        if (last === undefined) {
            return;
        }
        event.preventDefault();
        let value = props.value;
        for (const item of added) {
            value = toggle_choice(value, item, state);
        }
        was_enter_used = true;
        set_query(rest);
        props.on_change(value, choice_key(last));
    }

    return (
        <div
            class="permission-chooser"
            style={{"--permission-rule-width": `${props.width}px`}}
            onKeyDown={(event) => {
                // The popover's keys.
                if (event.key === "Tab" || event.key === "Escape") {
                    return;
                }
                const action = navigation.handle_key(event);
                const choice = choices()[navigation.active_index()];
                if (action === "select") {
                    if (choice !== undefined && !was_enter_used) {
                        choose(choice);
                        was_enter_used = query() !== "";
                    }
                } else if (action !== undefined) {
                    was_enter_used = false;
                }
                // Enter must not save the form around the rule.
                if (action !== undefined || event.key === "Enter") {
                    event.preventDefault();
                }
            }}
        >
            <Show when={has_search()}>
                <div class="filter-field permission-chooser-field">
                    <SearchIcon class="filter-field-icon" />
                    <input
                        ref={(element) => {
                            input = element;
                        }}
                        class="filter-field-input"
                        type="text"
                        autocomplete="off"
                        spellcheck="false"
                        placeholder={$t({defaultMessage: "Role, group or person"})}
                        aria-label={$t({defaultMessage: "Role, group or person"})}
                        role="combobox"
                        aria-autocomplete="list"
                        aria-expanded="true"
                        aria-controls={list_id}
                        aria-activedescendant={active_option()}
                        value={query()}
                        onInput={(event) => {
                            was_enter_used = false;
                            set_query(event.currentTarget.value);
                        }}
                        onPaste={paste_names}
                    />
                </div>
            </Show>
            <div
                ref={(element) => {
                    list = element;
                }}
                // Without the field, the list itself takes the keys.
                tabindex={has_search() ? undefined : 0}
                role={has_search() ? undefined : "group"}
                aria-label={
                    has_search() ? undefined : $t({defaultMessage: "Roles, groups and people"})
                }
                aria-activedescendant={has_search() ? undefined : active_option()}
                class="permission-chooser-choices"
            >
                <TypeaheadList
                    id={list_id}
                    label={$t({defaultMessage: "Roles, groups and people"})}
                    items={choices()}
                    query={query()}
                    navigation={navigation}
                    placement="inline"
                    is_checked={(choice) => is_chosen(choice, members())}
                    disabled_reason={(choice) =>
                        is_needed(choice, members(), props.config)
                            ? $t({defaultMessage: "Choose who else has this permission first."})
                            : undefined
                    }
                    on_select={choose}
                    render_item={(choice) => (
                        <ChoiceRow
                            choice={choice}
                            nobody_text={props.nobody_text}
                            count={count_choice(
                                choice,
                                plain_state(),
                                props.config.allow_everyone_group,
                            )}
                            email={
                                choice.type === "user" &&
                                repeated_names().has(choice.user.full_name)
                                    ? (choice.user.delivery_email ?? undefined)
                                    : undefined
                            }
                        />
                    )}
                />
                <Show when={choices().length === 0}>
                    <p class="permission-chooser-empty">
                        {$t({defaultMessage: "No matching results"})}
                    </p>
                </Show>
            </div>
        </div>
    );
}
