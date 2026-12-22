// The picker of a group setting, such as "Who can create public
// channels": a pill for each role, group or user that has the
// permission, and an input that suggests more, as zulip/zulip's
// group_setting_pill.ts with its input_pill.ts and pill_typeahead.ts
// (Apache-2.0). A group pill shows how many users it has, such as
// "Administrators (2)". A picker that may not be edited shows its pills as
// plain text.

import "./group_setting_picker.css";

import type {JSX} from "@solidjs/web";
import {For, Show, createMemo, createSignal, createUniqueId, onSettled} from "solid-js";

import {$t} from "../../i18n.ts";
import {CloseIcon} from "../../icons.tsx";
import {PillItem, PillList, focus_last_pill} from "../../pills/pill_list.tsx";
import {use_app} from "../../state/app_context.ts";
import type {GroupSettingValue} from "../../state/types.ts";
import {PersonTypeaheadItem, user_avatar_url} from "../../typeahead/person_typeahead_item.tsx";
import {
    TypeaheadList,
    create_typeahead_navigation,
    typeahead_option_id,
} from "../../typeahead/typeahead_list.tsx";
import {group_pill_card} from "../group_pills.ts";
import type {
    GroupSettingPill,
    GroupSettingSuggestion,
    PermissionSettingConfig,
} from "../realm_settings_data.ts";
import {
    get_group_setting_suggestions,
    group_member_count,
    pill_group_name,
    pills_from_value,
    value_from_pills,
} from "../realm_settings_data.ts";

export function GroupSettingPicker(props: {
    id?: string;
    // The setting's label, for screen readers.
    label: string;
    value: GroupSettingValue;
    on_change: (value: GroupSettingValue) => void;
    config: PermissionSettingConfig;
    // Members only count as full members after this many days; 0
    // hides the full members group.
    waiting_period_threshold: number;
    disabled?: boolean;
    // Shown while the picker is empty.
    placeholder: string;
    // Whether the input has text that is not a pill yet, which keeps
    // the setting from being saved.
    on_text_change?: (has_text: boolean) => void;
}): JSX.Element {
    const {state} = use_app();
    const list_id = createUniqueId();
    const [query, set_query] = createSignal("");
    // As in the web app, the suggestions open on a click in the field
    // or on typing, not when the field takes the focus, so that Tab
    // passes through quietly.
    const [open, set_open] = createSignal(false);
    const [invalid, set_invalid] = createSignal(false);
    let input: HTMLInputElement | undefined;
    let pill_list: HTMLElement | undefined;

    const pills = createMemo(() => pills_from_value(props.value, state));
    const suggestions = createMemo((): GroupSettingSuggestion[] =>
        open() && props.disabled !== true
            ? get_group_setting_suggestions(query(), {
                  state,
                  config: props.config,
                  pills: pills(),
                  waiting_period_threshold: props.waiting_period_threshold,
              })
            : [],
    );
    const navigation = create_typeahead_navigation(suggestions);

    onSettled(() => () => {
        props.on_text_change?.(false);
    });

    function set_text(text: string): void {
        set_query(text);
        set_invalid(false);
        props.on_text_change?.(text.trim() !== "");
    }

    function change_pills(next: GroupSettingPill[]): void {
        props.on_change(value_from_pills(next, state));
    }

    function choose(item: GroupSettingSuggestion): void {
        const pill: GroupSettingPill =
            item.type === "user_group"
                ? {type: "user_group", group_id: item.group.id}
                : {type: "user", user_id: item.user.user_id};
        change_pills([...pills(), pill]);
        input!.value = "";
        set_text("");
        set_open(false);
        input!.focus();
    }

    function remove(index: number): void {
        change_pills(pills().filter((_pill, i) => i !== index));
        set_open(false);
        input?.focus();
    }

    function on_keydown(event: KeyboardEvent): void {
        // With nothing typed, Tab moves on to the next control, as in
        // the web app, rather than picking the first suggestion.
        if (event.key === "Tab" && query().trim() === "") {
            return;
        }
        // The down arrow also opens the closed list, as a combobox's
        // does, for a keyboard user who has typed nothing yet.
        if (event.key === "ArrowDown" && !open()) {
            event.preventDefault();
            set_open(true);
            return;
        }
        const action = navigation.handle_key(event);
        if (action === "select") {
            const item = suggestions()[navigation.active_index()];
            if (item !== undefined) {
                event.preventDefault();
                choose(item);
            }
            return;
        }
        if (action === "close") {
            // Esc closes the suggestions, not the settings overlay, and
            // the focus stays in the field. A second Esc closes the
            // overlay.
            event.preventDefault();
            event.stopPropagation();
            set_open(false);
            return;
        }
        if (action === "moved") {
            event.preventDefault();
            return;
        }
        if (event.key === "Enter" && query().trim() !== "") {
            // Text that matches nothing cannot become a pill.
            event.preventDefault();
            set_invalid(true);
            return;
        }
        focus_last_pill(event, pill_list);
    }

    // What a pill shows: a group's name and size, or a user's
    // avatar and name.
    const pill_view = (
        pill: GroupSettingPill,
    ): {label: string; avatar?: string; count?: number} => {
        if (pill.type === "user_group") {
            const group = state.user_groups[pill.group_id];
            return group === undefined
                ? {label: $t({defaultMessage: "Unknown group"})}
                : {label: pill_group_name(group), count: group_member_count(group, state)};
        }
        const user = state.users[pill.user_id];
        return user === undefined
            ? {label: $t({defaultMessage: "Unknown user"})}
            : {label: user.full_name, avatar: user_avatar_url(user)};
    };

    return (
        <div
            class={[
                "group-setting-picker",
                {
                    "group-setting-picker-disabled": props.disabled === true,
                    "group-setting-picker-invalid": invalid(),
                },
            ]}
            onClick={(event) => {
                if (event.target === event.currentTarget) {
                    input?.focus();
                    set_open(true);
                }
            }}
        >
            <PillList
                ref={(element) => {
                    pill_list = element;
                }}
                label={props.label}
                input={() => input}
                on_remove={remove}
            >
                <For each={pills()}>
                    {(pill, index) => (
                        <PillItem
                            class="group-setting-pill"
                            text={pill_view(pill).label}
                            disabled={props.disabled}
                            card={group_pill_card(pill)}
                        >
                            <Show when={pill_view(pill).avatar}>
                                {(avatar) => (
                                    <img class="group-setting-pill-avatar" src={avatar()} alt="" />
                                )}
                            </Show>
                            <span dir="auto" class="group-setting-pill-label">
                                {pill_view(pill).label}
                            </span>
                            <Show when={pill_view(pill).count !== undefined}>
                                <span class="group-setting-pill-count">
                                    ({pill_view(pill).count})
                                </span>
                            </Show>
                            <Show when={props.disabled !== true}>
                                <button
                                    type="button"
                                    class="group-setting-pill-remove"
                                    tabindex="-1"
                                    aria-label={$t(
                                        {defaultMessage: "Remove {name}"},
                                        {name: pill_view(pill).label},
                                    )}
                                    onClick={() => {
                                        remove(index());
                                    }}
                                >
                                    <CloseIcon class="group-setting-pill-remove-icon" />
                                </button>
                            </Show>
                        </PillItem>
                    )}
                </For>
            </PillList>
            <div class="group-setting-picker-input-wrapper">
                <input
                    ref={(element) => {
                        input = element;
                    }}
                    id={props.id}
                    type="text"
                    class="group-setting-picker-input"
                    autocomplete="off"
                    disabled={props.disabled}
                    placeholder={pills().length === 0 ? props.placeholder : undefined}
                    aria-label={props.label}
                    role="combobox"
                    aria-expanded={suggestions().length > 0 ? "true" : "false"}
                    aria-controls={list_id}
                    aria-autocomplete="list"
                    aria-invalid={invalid() ? "true" : undefined}
                    aria-activedescendant={
                        suggestions().length > 0
                            ? typeahead_option_id(list_id, navigation.active_index())
                            : undefined
                    }
                    onClick={() => {
                        set_open(true);
                    }}
                    onBlur={() => {
                        set_open(false);
                        set_invalid(query().trim() !== "");
                    }}
                    onInput={(event) => {
                        set_text(event.currentTarget.value);
                        set_open(true);
                    }}
                    onKeyDown={on_keydown}
                />
                <TypeaheadList
                    id={list_id}
                    label={props.label}
                    items={suggestions()}
                    navigation={navigation}
                    placement="below"
                    class="group-setting-picker-typeahead"
                    on_select={(item) => {
                        choose(item);
                    }}
                    render_item={(item) => <PersonTypeaheadItem item={item} is_dm={false} />}
                />
            </div>
        </div>
    );
}
