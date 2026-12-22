// The compose box's direct message recipient field: a pill for each
// recipient and an input that suggests people and groups, as the web
// app's #private_message_recipient with its input_pill.ts and
// composebox_typeahead.ts. Backspace in the empty input, as the Left
// key at its start, focuses the last pill; the Left and Right keys
// move between pills, and Backspace removes the focused one. Enter,
// a comma or pasting makes pills of the user ids or emails typed.

import "./dm_recipient_input.css";

import type {JSX} from "@solidjs/web";
import {For, createMemo, createSignal, createUniqueId} from "solid-js";

import {$t} from "../i18n.ts";
import {CloseIcon, SquarePlusIcon} from "../icons.tsx";
import {reading_order_key} from "../layout/page_direction.ts";
import {use_app} from "../state/app_context.ts";
import {create_lazy_snapshot} from "../typeahead/lazy_snapshot.ts";
import {build_recency} from "../typeahead/people_ranking.ts";
import {PersonTypeaheadItem, user_avatar_url} from "../typeahead/person_typeahead_item.tsx";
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
    const recency = create_lazy_snapshot(() => build_recency(state));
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
    let pills: HTMLElement | undefined;

    const suggestions = createMemo((): DmRecipientSuggestion[] =>
        query().trim() === "" && !browsing()
            ? []
            : get_dm_recipient_suggestions(query(), state, {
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

    function pill_elements(): HTMLElement[] {
        return [...pills!.querySelectorAll<HTMLElement>(".dm-pill")];
    }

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
        const at_start = field.selectionStart === 0 && field.selectionEnd === 0;
        const key = reading_order_key(event.key);
        if (at_start && (key === "Backspace" || key === "ArrowLeft")) {
            const last = pill_elements().at(-1);
            if (last !== undefined) {
                event.preventDefault();
                last.focus();
            }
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

    function on_pill_keydown(event: KeyboardEvent, pill: HTMLElement, user_id: number): void {
        const current = pill_elements();
        const index = current.indexOf(pill);
        switch (reading_order_key(event.key)) {
            case "ArrowLeft":
                event.preventDefault();
                current[Math.max(0, index - 1)]!.focus();
                break;
            case "ArrowRight":
                event.preventDefault();
                (current[index + 1] ?? input!).focus();
                break;
            case "Backspace":
            case "Delete":
                event.preventDefault();
                remove(user_id);
                break;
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
            onClick={(event) => {
                if (event.target === event.currentTarget) {
                    input!.focus();
                }
            }}
        >
            <span
                class="dm-recipient-pills"
                ref={(element) => {
                    pills = element;
                }}
                role="list"
                aria-label={$t({defaultMessage: "Recipients"})}
            >
                <For each={props.user_ids}>
                    {(user_id) => (
                        <span
                            class={[
                                "dm-pill",
                                {"dm-pill-deactivated": state.users[user_id]?.is_active === false},
                            ]}
                            role="listitem"
                            tabindex="0"
                            aria-label={user_name(user_id)}
                            onKeyDown={(event) => {
                                on_pill_keydown(event, event.currentTarget, user_id);
                            }}
                        >
                            <img
                                class="dm-pill-image"
                                src={
                                    state.users[user_id] === undefined
                                        ? `/avatar/${user_id}`
                                        : user_avatar_url(state.users[user_id])
                                }
                                alt=""
                            />
                            <span dir="auto" class="dm-pill-name">
                                {user_name(user_id)}
                            </span>
                            <button
                                type="button"
                                class="dm-pill-remove"
                                tabindex="-1"
                                aria-label={$t(
                                    {defaultMessage: "Remove {name}"},
                                    {name: user_name(user_id)},
                                )}
                                onClick={() => {
                                    remove(user_id);
                                }}
                            >
                                <CloseIcon class="dm-pill-remove-icon" />
                            </button>
                        </span>
                    )}
                </For>
            </span>
            <TypeaheadList
                id={list_id}
                label={$t({defaultMessage: "People"})}
                items={suggestions()}
                navigation={navigation}
                on_select={choose}
                render_item={(item) => <PersonTypeaheadItem item={item} is_dm={true} />}
            />
            <input
                ref={(element) => {
                    input = element;
                    props.ref?.(element);
                }}
                class="dm-recipient-input"
                type="text"
                autocomplete="off"
                spellcheck="false"
                placeholder={props.user_ids.length === 0 ? $t({defaultMessage: "Add users"}) : ""}
                aria-label={$t({defaultMessage: "Add recipients"})}
                aria-invalid={invalid() || props.error_id !== undefined ? "true" : undefined}
                aria-describedby={props.error_id}
                role="combobox"
                aria-autocomplete="list"
                aria-expanded={shown() ? "true" : "false"}
                aria-controls={list_id}
                aria-activedescendant={
                    shown() ? typeahead_option_id(list_id, navigation.active_index()) : undefined
                }
                onInput={(event) => {
                    set_invalid(false);
                    set_browsing(false);
                    set_query(event.currentTarget.value);
                }}
                onKeyDown={on_input_keydown}
                onPaste={(event) => {
                    const text = event.clipboardData?.getData("text/plain");
                    if (text === undefined) {
                        return;
                    }
                    event.preventDefault();
                    const field = event.currentTarget;
                    const value =
                        field.value.slice(0, field.selectionStart ?? field.value.length) +
                        text +
                        field.value.slice(field.selectionEnd ?? field.value.length);
                    // As input_pill, pasted text that is not a pill is
                    // left for the user to finish, without flagging it.
                    set_invalid(false);
                    add_from_text(value);
                }}
                onBlur={() => {
                    set_browsing(false);
                    set_query("");
                }}
            />
            <button
                type="button"
                class="dm-recipient-add-button"
                // As in Zulip, Tab goes from the recipients to the
                // message.
                tabindex="-1"
                aria-label={$t({defaultMessage: "Add recipient"})}
                data-tooltip={$t({defaultMessage: "Add recipient"})}
                onMouseDown={(event) => {
                    event.preventDefault();
                }}
                onClick={() => {
                    input!.focus();
                    set_browsing(true);
                }}
            >
                <SquarePlusIcon class="dm-recipient-add-icon" />
            </button>
        </div>
    );
}
