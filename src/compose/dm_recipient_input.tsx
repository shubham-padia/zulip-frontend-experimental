// The compose box's direct message recipient field: a pill for each
// recipient and an input that suggests people and groups, as the web
// app's #private_message_recipient with its input_pill.ts and
// composebox_typeahead.ts. pill_list.tsx has the keys of the pills.
// Enter, a comma or pasting makes pills of the user ids or emails typed.

import "./dm_recipient_input.css";

import type {JSX} from "@solidjs/web";
import {For, createMemo, createSignal, createUniqueId} from "solid-js";

import {IconButton} from "../controls/icon_button.tsx";
import {$t} from "../i18n.ts";
import {SquarePlusIcon} from "../icons.tsx";
import {first_names} from "../pills/first_names.ts";
import {
    PillItem,
    PillList,
    UserPillImage,
    UserPillMarks,
    focus_last_pill,
} from "../pills/pill_list.tsx";
import {text_after_paste} from "../pills/pill_text.ts";
import {use_app} from "../state/app_context.ts";
import {with_plain_users} from "../state/plain_state.ts";
import {create_recency_snapshot} from "../typeahead/people_ranking.ts";
import {PersonTypeaheadItem} from "../typeahead/person_typeahead_item.tsx";
import {
    TypeaheadList,
    create_typeahead_navigation,
    typeahead_option_id,
} from "../typeahead/typeahead_list.tsx";

import type {DmRecipientSuggestion} from "./dm_recipients.ts";
import {
    add_dm_recipient,
    add_dm_recipients_from_text,
    get_dm_recipient_suggestions,
} from "./dm_recipients.ts";

export function DmRecipientInput(props: {
    user_ids: number[];
    on_change: (user_ids: number[]) => void;
    // Enter in the empty input, to move on to the message.
    on_enter?: () => void;
    // The id of the field's error, if it has one.
    error_id?: string | undefined;
    shaking?: boolean;
    on_shake_end?: () => void;
    // For the compose box to focus the input.
    ref?: (element: HTMLInputElement) => void;
}): JSX.Element {
    const {state} = use_app();
    const list_id = createUniqueId();
    const [query, set_query_signal] = createSignal("");
    // How recently people wrote, worked out when the user starts
    // typing a name, and kept until the input is empty again.
    const recency = create_recency_snapshot(state);
    function set_query(value: string): void {
        if (value.trim() === "") {
            recency.clear();
        }
        set_query_signal(value);
    }
    // Set when Enter or a comma could not make a pill of the text.
    const [invalid, set_invalid] = createSignal(false);
    // Set by the Add recipient button, to list people before the
    // user types, as Zulip's lookup of an empty query.
    const [browsing, set_browsing] = createSignal(false);
    let input: HTMLInputElement | undefined;
    let pill_list: HTMLElement | undefined;

    const suggestions = createMemo((): DmRecipientSuggestion[] =>
        query().trim() === "" && !browsing()
            ? []
            : get_dm_recipient_suggestions(query(), with_plain_users(state), {
                  user_ids: props.user_ids,
                  recency: recency.get(),
                  stream_id: undefined,
                  topic: undefined,
              }),
    );
    const navigation = create_typeahead_navigation(suggestions);
    const shown = (): boolean => suggestions().length > 0;

    function user_name(user_id: number): string {
        return state.users[user_id]?.full_name ?? $t({defaultMessage: "Unknown user"});
    }

    const shown_names = createMemo(() => first_names(props.user_ids.map((id) => user_name(id))));

    function choose(item: DmRecipientSuggestion): void {
        props.on_change(add_dm_recipient(props.user_ids, item, state));
        set_browsing(false);
        set_query("");
        input!.value = "";
        input!.focus();
    }

    // Makes pills of what text names, leaving the rest in the input.
    // Returns whether all of it became pills.
    function add_from_text(text: string): boolean {
        const {user_ids, rest} = add_dm_recipients_from_text(props.user_ids, text, state);
        if (user_ids.some((user_id, index) => user_id !== props.user_ids[index])) {
            props.on_change(user_ids);
        }
        input!.value = rest;
        set_query(rest);
        return rest === "";
    }

    function remove(user_id: number): void {
        props.on_change(props.user_ids.filter((id) => id !== user_id));
        input!.focus();
    }

    function on_input_keydown(event: KeyboardEvent): void {
        if (shown()) {
            const action = navigation.handle_key(event);
            if (action !== undefined) {
                event.preventDefault();
                if (action === "select") {
                    choose(suggestions()[navigation.active_index()]!);
                } else if (action === "close") {
                    set_browsing(false);
                    set_query("");
                }
                return;
            }
        }
        const field = input!;
        if (focus_last_pill(event, pill_list)) {
            return;
        }
        if ((event.key === "Enter" && !event.isComposing) || event.key === ",") {
            event.preventDefault();
            if (field.value.trim() !== "") {
                // Text that names no one stays, to be fixed.
                set_invalid(!add_from_text(field.value));
            } else if (event.key === "Enter") {
                props.on_enter?.();
            }
        }
    }

    function focus_from_empty_part(event: MouseEvent): void {
        if (event.target === event.currentTarget) {
            input!.focus();
        }
    }

    return (
        <div
            class={[
                "dm-recipient-field",
                {
                    "dm-recipient-invalid": invalid() || props.error_id !== undefined,
                    "compose-shake": props.shaking === true,
                },
            ]}
            onAnimationEnd={() => props.on_shake_end?.()}
            onClick={focus_from_empty_part}
        >
            <div class="dm-recipient-lines" onClick={focus_from_empty_part}>
                <PillList
                    ref={(element) => {
                        pill_list = element;
                    }}
                    label={$t({defaultMessage: "Recipients"})}
                    input={() => input}
                    on_remove={(index) => {
                        remove(props.user_ids[index]!);
                    }}
                >
                    <For each={props.user_ids}>
                        {(user_id, index) => (
                            <PillItem
                                name={user_name(user_id)}
                                first_name={state.users[user_id] && shown_names()[index()]}
                                image={<UserPillImage user_id={user_id} />}
                                deactivated={state.users[user_id]?.is_active === false}
                                on_remove={() => {
                                    remove(user_id);
                                }}
                            >
                                <UserPillMarks user_id={user_id} show_status />
                            </PillItem>
                        )}
                    </For>
                </PillList>
                <TypeaheadList
                    id={list_id}
                    label={$t({defaultMessage: "People"})}
                    items={suggestions()}
                    query={query()}
                    navigation={navigation}
                    on_select={choose}
                    render_item={(item) => <PersonTypeaheadItem item={item} is_dm={true} />}
                />
                <input
                    ref={(element) => {
                        input = element;
                        props.ref?.(element);
                    }}
                    class={[
                        "dm-recipient-input",
                        {"dm-recipient-input-spare": props.user_ids.length > 0 && query() === ""},
                    ]}
                    type="text"
                    autocomplete="off"
                    spellcheck="false"
                    placeholder={
                        props.user_ids.length === 0 ? $t({defaultMessage: "Add users"}) : ""
                    }
                    aria-label={$t({defaultMessage: "Add recipients"})}
                    aria-invalid={invalid() || props.error_id !== undefined ? "true" : undefined}
                    aria-describedby={props.error_id}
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
                        set_invalid(false);
                        set_browsing(false);
                        set_query(event.currentTarget.value);
                    }}
                    onKeyDown={on_input_keydown}
                    onPaste={(event) => {
                        const text = text_after_paste(event);
                        if (text === undefined) {
                            return;
                        }
                        event.preventDefault();
                        // As input_pill, pasted text that is not a pill is
                        // left for the user to finish, without flagging it.
                        set_invalid(false);
                        add_from_text(text);
                    }}
                    onBlur={() => {
                        set_browsing(false);
                        set_query("");
                    }}
                />
            </div>
            <IconButton
                class="dm-recipient-add-button"
                label={$t({defaultMessage: "Add recipient"})}
                icon={SquarePlusIcon}
                size="small"
                // As in Zulip, Tab goes from the recipients to the
                // message.
                tabindex="-1"
                onMouseDown={(event) => {
                    event.preventDefault();
                }}
                onClick={() => {
                    input!.focus();
                    set_browsing(true);
                }}
            />
        </div>
    );
}
