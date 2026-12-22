// A field of user, user group and channel pills with a typeahead, as
// the web app's "Add subscribers" input (add_subscribers_pill.ts with
// input_pill.ts, Apache-2.0). A group pill shows how many users it
// has, such as "Administrators (2)". Group settings use GroupSettingPicker
// instead, whose pills make a group setting's value.

import "./settings_user_pill_input.css";

import type {JSX} from "@solidjs/web";
import {For, Show, createMemo, createSignal, createUniqueId, onSettled} from "solid-js";

import {$t} from "../../i18n.ts";
import {ChannelIcon, CloseIcon} from "../../icons.tsx";
import {PillItem, PillList, focus_last_pill} from "../../pills/pill_list.tsx";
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
import {group_pill_card, pill_of_suggestion} from "../group_pills.ts";

export function SettingsGroupPillInput(props: {
    id?: string;
    // For screen readers.
    label: string;
    placeholder?: string;
    pills: readonly GroupPill[];
    // What the typeahead offers for a query, given the pills.
    suggest: (query: string) => GroupPillSuggestion[];
    on_change: (pills: GroupPill[]) => void;
    // Whether the input has text that is not a pill yet, which keeps
    // the form from being submitted.
    on_text_change?: (has_text: boolean) => void;
    disabled?: boolean;
}): JSX.Element {
    const {state} = use_app();
    const list_id = createUniqueId();
    const [query, set_query] = createSignal("");
    const [focused, set_focused] = createSignal(false);
    const [invalid, set_invalid] = createSignal(false);
    let input: HTMLInputElement | undefined;
    let pill_list: HTMLElement | undefined;

    const suggestions = createMemo((): GroupPillSuggestion[] =>
        focused() ? props.suggest(query()) : [],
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

    function choose(item: GroupPillSuggestion): void {
        set_text("");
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

    // What copying a pill copies: a group's name without its size.
    function pill_text(pill: GroupPill): string {
        const group = pill.type === "user_group" ? state.user_groups[pill.group_id] : undefined;
        return group === undefined ? pill_label(pill) : get_display_group_name(group.name);
    }

    return (
        <div
            class={[
                "settings-user-pill-input",
                {
                    "settings-user-pill-input-disabled": props.disabled === true,
                    "settings-user-pill-input-invalid": invalid(),
                },
            ]}
            onClick={(event) => {
                if (event.target === event.currentTarget) {
                    input?.focus();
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
                <For each={props.pills}>
                    {(pill, index) => (
                        <PillItem
                            text={pill_text(pill)}
                            disabled={props.disabled}
                            card={group_pill_card(pill)}
                            class={[
                                "settings-input-pill",
                                {
                                    "settings-input-pill-deactivated":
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
                            <Show
                                when={pill.type === "user" ? state.users[pill.user_id] : undefined}
                            >
                                {(user) => (
                                    <img
                                        class="settings-input-pill-image"
                                        src={user_avatar_url(user())}
                                        alt=""
                                    />
                                )}
                            </Show>
                            <span dir="auto" class="settings-input-pill-name">
                                {pill_label(pill)}
                            </span>
                            <Show when={props.disabled !== true}>
                                <button
                                    type="button"
                                    class="settings-input-pill-remove"
                                    tabindex="-1"
                                    aria-label={$t(
                                        {defaultMessage: "Remove {name}"},
                                        {name: pill_label(pill)},
                                    )}
                                    onClick={() => {
                                        remove(index());
                                    }}
                                >
                                    <CloseIcon class="settings-input-pill-remove-icon" />
                                </button>
                            </Show>
                        </PillItem>
                    )}
                </For>
            </PillList>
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
                aria-invalid={invalid() ? "true" : undefined}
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
                    set_text(event.currentTarget.value);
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
                    focus_last_pill(event, pill_list);
                }}
                onBlur={() => {
                    set_focused(false);
                    set_invalid(query().trim() !== "");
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
