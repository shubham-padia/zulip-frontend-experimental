// A field of user, user group and channel pills with a typeahead, as
// the web app's "Add subscribers" input (add_subscribers_pill.ts with
// input_pill.ts, Apache-2.0). A group pill shows how many users it
// has, such as "Administrators (2)". Backspace in the empty input
// removes the last pill. Group settings use GroupSettingPicker
// instead, whose pills make a group setting's value.

import "./settings_user_pill_input.css";

import type {JSX} from "@solidjs/web";
import {For, Show, createMemo, createSignal, createUniqueId} from "solid-js";

import {$t} from "../../i18n.ts";
import {ChannelIcon, CloseIcon} from "../../icons.tsx";
import {use_app} from "../../state/app_context.ts";
import {get_recursive_group_members} from "../../state/user_groups.ts";
import {get_display_group_name} from "../../typeahead/people_ranking.ts";
import {PersonTypeaheadItem, user_avatar_url} from "../../typeahead/person_typeahead_item.tsx";
import {
    TypeaheadList,
    create_typeahead_navigation,
    typeahead_option_id,
} from "../../typeahead/typeahead_list.tsx";
import type {GroupPill, GroupPillSuggestion} from "../group_pills.ts";
import {pill_of_suggestion} from "../group_pills.ts";

export function SettingsGroupPillInput(props: {
    id?: string;
    // For screen readers.
    label: string;
    placeholder?: string;
    pills: readonly GroupPill[];
    // What the typeahead offers for a query, given the pills.
    suggest: (query: string) => GroupPillSuggestion[];
    on_change: (pills: GroupPill[]) => void;
    disabled?: boolean;
}): JSX.Element {
    const {state} = use_app();
    const list_id = createUniqueId();
    const [query, set_query] = createSignal("");
    const [focused, set_focused] = createSignal(false);
    let input: HTMLInputElement | undefined;

    const suggestions = createMemo((): GroupPillSuggestion[] =>
        focused() ? props.suggest(query()) : [],
    );
    const navigation = create_typeahead_navigation(suggestions);

    function choose(item: GroupPillSuggestion): void {
        set_query("");
        if (input !== undefined) {
            input.value = "";
            input.focus();
        }
        props.on_change([...props.pills, pill_of_suggestion(item)]);
    }

    function remove(index: number): void {
        props.on_change(props.pills.filter((_pill, other) => other !== index));
    }

    function pill_label(pill: GroupPill): string {
        if (pill.type === "user") {
            return state.users[pill.user_id]?.full_name ?? $t({defaultMessage: "Unknown user"});
        }
        if (pill.type === "channel") {
            return state.channels[pill.channel_id]?.name ?? $t({defaultMessage: "Unknown channel"});
        }
        const group = state.user_groups[pill.group_id];
        if (group === undefined) {
            return $t({defaultMessage: "Unknown group"});
        }
        return $t(
            {defaultMessage: "{group_name} ({count})"},
            {
                group_name: get_display_group_name(group.name),
                count: get_recursive_group_members(group, state).size,
            },
        );
    }

    return (
        <div
            class={[
                "settings-user-pill-input",
                {"settings-user-pill-input-disabled": props.disabled === true},
            ]}
            onClick={(event) => {
                if (event.target === event.currentTarget) {
                    input?.focus();
                }
            }}
        >
            <For each={props.pills}>
                {(pill, index) => (
                    <span
                        class={[
                            "settings-user-pill",
                            {
                                "settings-user-pill-deactivated":
                                    pill.type === "user" &&
                                    state.users[pill.user_id]?.is_active === false,
                            },
                        ]}
                    >
                        <Show
                            when={
                                pill.type === "channel"
                                    ? state.channels[pill.channel_id]
                                    : undefined
                            }
                        >
                            {(channel) => (
                                <ChannelIcon
                                    class="settings-user-pill-channel-icon"
                                    channel={channel()}
                                />
                            )}
                        </Show>
                        <Show when={pill.type === "user" ? state.users[pill.user_id] : undefined}>
                            {(user) => (
                                <img
                                    class="settings-user-pill-image"
                                    src={user_avatar_url(user())}
                                    alt=""
                                />
                            )}
                        </Show>
                        <span dir="auto" class="settings-user-pill-name">
                            {pill_label(pill)}
                        </span>
                        <Show when={props.disabled !== true}>
                            <button
                                type="button"
                                class="settings-user-pill-remove"
                                aria-label={$t(
                                    {defaultMessage: "Remove {name}"},
                                    {name: pill_label(pill)},
                                )}
                                onClick={() => {
                                    remove(index());
                                }}
                            >
                                <CloseIcon class="settings-user-pill-remove-icon" />
                            </button>
                        </Show>
                    </span>
                )}
            </For>
            <input
                ref={(element) => {
                    input = element;
                }}
                id={props.id}
                class="settings-user-pill-input-text"
                type="text"
                autocomplete="off"
                spellcheck="false"
                disabled={props.disabled}
                placeholder={props.pills.length === 0 ? props.placeholder : undefined}
                aria-label={props.label}
                role="combobox"
                aria-autocomplete="list"
                aria-expanded={suggestions().length > 0 ? "true" : "false"}
                aria-controls={list_id}
                aria-activedescendant={
                    suggestions().length > 0
                        ? typeahead_option_id(list_id, navigation.active_index())
                        : undefined
                }
                onFocus={() => {
                    set_focused(true);
                }}
                onInput={(event) => {
                    set_query(event.currentTarget.value);
                }}
                onKeyDown={(event) => {
                    // With nothing typed, Tab moves on to the next
                    // control, rather than adding the first of the
                    // suggestions that show on focus.
                    if (event.key === "Tab" && query().trim() === "") {
                        return;
                    }
                    const action =
                        suggestions().length > 0 ? navigation.handle_key(event) : undefined;
                    if (action !== undefined) {
                        event.preventDefault();
                        if (action === "select") {
                            const item = suggestions()[navigation.active_index()];
                            if (item !== undefined) {
                                choose(item);
                            }
                        } else if (action === "close") {
                            // Not the overlay the input is in.
                            event.stopPropagation();
                            set_focused(false);
                        }
                        return;
                    }
                    if (
                        event.key === "Backspace" &&
                        event.currentTarget.value === "" &&
                        props.pills.length > 0
                    ) {
                        event.preventDefault();
                        remove(props.pills.length - 1);
                    }
                }}
                onBlur={() => {
                    set_focused(false);
                    set_query("");
                    if (input !== undefined) {
                        input.value = "";
                    }
                }}
            />
            <TypeaheadList
                id={list_id}
                label={$t({defaultMessage: "Users and groups"})}
                items={suggestions()}
                navigation={navigation}
                on_select={choose}
                render_item={(item) =>
                    item.type === "channel" ? (
                        <span class="settings-user-pill-channel-item">
                            <ChannelIcon
                                class="settings-user-pill-channel-icon"
                                channel={item.channel}
                            />
                            {item.channel.name}
                        </span>
                    ) : (
                        <PersonTypeaheadItem item={item} is_dm={false} />
                    )
                }
                placement="below"
            />
        </div>
    );
}
