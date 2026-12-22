// A field of user pills with a typeahead that suggests people, as
// the web app's person_picker for custom profile fields of the
// "Users" type (custom_profile_fields_ui.ts with user_pill.ts and
// pill_typeahead.ts, Apache-2.0). Bots are not offered.

import "./settings_user_pill_input.css";

import type {JSX} from "@solidjs/web";
import {For, Show, createMemo, createSignal, createUniqueId} from "solid-js";

import {$t} from "../../i18n.ts";
import {CloseIcon} from "../../icons.tsx";
import {PillItem, PillList, focus_last_pill} from "../../pills/pill_list.tsx";
import {use_app} from "../../state/app_context.ts";
import {create_lazy_snapshot} from "../../typeahead/lazy_snapshot.ts";
import type {UserItem} from "../../typeahead/people_ranking.ts";
import {build_recency} from "../../typeahead/people_ranking.ts";
import {get_person_suggestions} from "../../typeahead/person_suggestions.ts";
import {PersonTypeaheadItem, user_avatar_url} from "../../typeahead/person_typeahead_item.tsx";
import {
    TypeaheadList,
    create_typeahead_navigation,
    typeahead_option_id,
} from "../../typeahead/typeahead_list.tsx";

export function SettingsUserPillInput(props: {
    id?: string;
    user_ids: readonly number[];
    on_change: (user_ids: number[]) => void;
    disabled?: boolean;
    label: string;
}): JSX.Element {
    const {state} = use_app();
    const list_id = createUniqueId();
    const [query, set_query_signal] = createSignal("");
    // How recently people wrote, kept until the input is empty again.
    const recency = create_lazy_snapshot(() => build_recency(state));
    function set_query(value: string): void {
        if (value.trim() === "") {
            recency.clear();
        }
        set_query_signal(value);
    }
    let input: HTMLInputElement | undefined;
    let pill_list: HTMLElement | undefined;

    const suggestions = createMemo((): UserItem[] => {
        if (query().trim() === "") {
            return [];
        }
        return get_person_suggestions(query(), state, {
            want_broadcast: false,
            is_dm: false,
            groups: "dm",
            stream_id: undefined,
            topic: undefined,
            recency: recency.get(),
            exclude_user_ids: props.user_ids,
        }).filter((item): item is UserItem => item.type === "user" && !item.user.is_bot);
    });
    const navigation = create_typeahead_navigation(suggestions);

    function user_name(user_id: number): string {
        return state.users[user_id]?.full_name ?? $t({defaultMessage: "Unknown user"});
    }

    function choose(item: UserItem): void {
        set_query("");
        if (input !== undefined) {
            input.value = "";
            input.focus();
        }
        props.on_change([...props.user_ids, item.user.user_id]);
    }

    function remove(user_id: number): void {
        props.on_change(props.user_ids.filter((id) => id !== user_id));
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
            <PillList
                ref={(element) => {
                    pill_list = element;
                }}
                label={props.label}
                input={() => input}
                on_remove={(index) => {
                    remove(props.user_ids[index]!);
                }}
            >
                <For each={props.user_ids}>
                    {(user_id) => (
                        <PillItem
                            text={user_name(user_id)}
                            disabled={props.disabled}
                            card={{kind: "user_card", user_id}}
                            class={[
                                "settings-input-pill",
                                {
                                    "settings-input-pill-deactivated":
                                        state.users[user_id]?.is_active === false,
                                },
                            ]}
                        >
                            <img
                                class="settings-input-pill-image"
                                src={
                                    state.users[user_id] === undefined
                                        ? `/avatar/${user_id}`
                                        : user_avatar_url(state.users[user_id])
                                }
                                alt=""
                            />
                            <span dir="auto" class="settings-input-pill-name">
                                {user_name(user_id)}
                            </span>
                            <Show when={props.disabled !== true}>
                                <button
                                    type="button"
                                    class="settings-input-pill-remove"
                                    tabindex="-1"
                                    aria-label={$t(
                                        {defaultMessage: "Remove {name}"},
                                        {name: user_name(user_id)},
                                    )}
                                    onClick={() => {
                                        remove(user_id);
                                    }}
                                >
                                    <CloseIcon class="settings-input-pill-remove-icon" />
                                </button>
                            </Show>
                        </PillItem>
                    )}
                </For>
            </PillList>
            <Show when={props.disabled !== true}>
                <input
                    ref={(element) => {
                        input = element;
                    }}
                    id={props.id}
                    class="settings-user-pill-input-text"
                    type="text"
                    autocomplete="off"
                    spellcheck="false"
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
                    onInput={(event) => {
                        set_query(event.currentTarget.value);
                    }}
                    onKeyDown={(event) => {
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
                                // Not the settings overlay.
                                event.stopPropagation();
                                set_query("");
                            }
                            return;
                        }
                        focus_last_pill(event, pill_list);
                    }}
                    onBlur={() => {
                        set_query("");
                    }}
                />
                <TypeaheadList
                    id={list_id}
                    label={$t({defaultMessage: "People"})}
                    items={suggestions()}
                    navigation={navigation}
                    on_select={choose}
                    render_item={(item) => <PersonTypeaheadItem item={item} is_dm={false} />}
                    placement="below"
                />
            </Show>
        </div>
    );
}
