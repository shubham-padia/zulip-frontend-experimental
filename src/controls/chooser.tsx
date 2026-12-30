// What a popover shows to choose from a long list, such as of people: a
// field that finds, and the options below it, with a check mark at those
// chosen. The keys work from the field.

import "./chooser.css";
import "./filter_field.css";

import type {JSX} from "@solidjs/web";
import {Show, createMemo, createSignal, createUniqueId, onSettled} from "solid-js";

import {$t, intl} from "../i18n.ts";
import {CheckIcon, SearchIcon} from "../icons.tsx";
import {is_duplicate_full_name} from "../people.ts";
import {text_after_paste} from "../pills/pill_text.ts";
import {is_sheet_mode} from "../popovers/popover_sheet.ts";
import {use_app} from "../state/app_context.ts";
import type {User} from "../state/types.ts";
import {MatchedText} from "../typeahead/matched_text.tsx";
import {
    TypeaheadList,
    create_typeahead_navigation,
    typeahead_option_id,
} from "../typeahead/typeahead_list.tsx";
import {UserPicture} from "../user_picture/user_picture.tsx";

import {PersonLabel} from "./person_label.tsx";

// An option's row. Its picture has the class chooser-picture.
export function ChooserRow(props: {
    picture: JSX.Element;
    name: string;
    // After the name.
    children?: JSX.Element;
    count?: number | undefined;
}): JSX.Element {
    return (
        <>
            {props.picture}
            <span class="chooser-text">
                <span dir="auto" class="chooser-name">
                    <MatchedText text={props.name} />
                </span>
                {props.children}
            </span>
            <Show when={props.count !== undefined}>
                <span class="chooser-count">{intl.formatNumber(props.count ?? 0)}</span>
            </Show>
            <CheckIcon class="chooser-check" />
        </>
    );
}

export function ChooserPersonRow(props: {user: User}): JSX.Element {
    const {state} = use_app();
    return (
        <ChooserRow
            picture={
                <UserPicture class="chooser-picture" user_id={props.user.user_id} loading="lazy" />
            }
            name={props.user.full_name}
        >
            <PersonLabel person={props.user} />
            {/* Tells apart people of the same name. */}
            <Show
                when={
                    is_duplicate_full_name(props.user.full_name, state)
                        ? props.user.delivery_email
                        : undefined
                }
            >
                {(email) => <span class="chooser-email">{email()}</span>}
            </Show>
        </ChooserRow>
    );
}

export function Chooser<T>(props: {
    // The options for what is typed, at first for "".
    find: (query: string) => T[];
    // What the options are, for screen readers.
    label: string;
    // What the field finds. Without it, there is no field, as for a
    // list of only a few.
    field_label?: string | undefined;
    // In pixels, as far as the window has room.
    width: number;
    is_chosen: (option: T) => boolean;
    disabled_reason?: (option: T) => string | undefined;
    on_choose: (option: T) => void;
    // Takes a pasted text that has several names, and gives back what
    // stays in the field. Undefined leaves the paste to the field.
    on_paste_names?: (text: string) => string | undefined;
    render_option: (option: T) => JSX.Element;
}): JSX.Element {
    const list_id = createUniqueId();
    const [query, set_query] = createSignal("");
    const options = createMemo(() => props.find(query()));
    // Enter picks nothing before something is typed or the arrow keys
    // are used, as it may be the Enter that opened the chooser.
    const navigation = create_typeahead_navigation(options, () => (query() === "" ? -1 : 0));
    const active_option = (): string | undefined =>
        options().length === 0 || navigation.active_index() < 0
            ? undefined
            : typeahead_option_id(list_id, navigation.active_index());
    const has_field = (): boolean => props.field_label !== undefined;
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

    function choose(option: T): void {
        props.on_choose(option);
        // What is typed next finds someone else. Without the focus, as on
        // a phone, the field would open the keyboard.
        if (document.activeElement === input) {
            input?.select();
        }
    }

    return (
        <div
            class="chooser"
            style={{"--chooser-width": `${props.width}px`}}
            onKeyDown={(event) => {
                // The popover's keys.
                if (event.key === "Tab" || event.key === "Escape") {
                    return;
                }
                const action = navigation.handle_key(event);
                const option = options()[navigation.active_index()];
                if (action === "select") {
                    if (option !== undefined && !was_enter_used) {
                        choose(option);
                        was_enter_used = query() !== "";
                    }
                } else if (action !== undefined) {
                    was_enter_used = false;
                }
                // Enter must not save the form around the chooser.
                if (action !== undefined || event.key === "Enter") {
                    event.preventDefault();
                }
            }}
        >
            <Show when={props.field_label}>
                {(field_label) => (
                    <div class="filter-field chooser-field">
                        <SearchIcon class="filter-field-icon" />
                        <input
                            ref={(element) => {
                                input = element;
                            }}
                            class="filter-field-input"
                            type="text"
                            autocomplete="off"
                            spellcheck="false"
                            placeholder={field_label()}
                            aria-label={field_label()}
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
                            onPaste={(event) => {
                                const text = text_after_paste(event);
                                const rest =
                                    text !== undefined && /[\n,]/.test(text)
                                        ? props.on_paste_names?.(text)
                                        : undefined;
                                if (rest !== undefined) {
                                    event.preventDefault();
                                    was_enter_used = true;
                                    set_query(rest);
                                }
                            }}
                        />
                    </div>
                )}
            </Show>
            <div
                ref={(element) => {
                    list = element;
                }}
                // Without the field, the list itself takes the keys.
                tabindex={has_field() ? undefined : 0}
                role={has_field() ? undefined : "group"}
                aria-label={has_field() ? undefined : props.label}
                aria-activedescendant={has_field() ? undefined : active_option()}
                class="chooser-options"
            >
                <TypeaheadList
                    id={list_id}
                    label={props.label}
                    items={options()}
                    query={query()}
                    navigation={navigation}
                    placement="inline"
                    is_checked={(option) => props.is_chosen(option)}
                    disabled_reason={(option) => props.disabled_reason?.(option)}
                    on_select={choose}
                    render_item={(option) => props.render_option(option)}
                />
                <Show when={options().length === 0}>
                    <p class="chooser-empty">{$t({defaultMessage: "No matching results"})}</p>
                </Show>
            </div>
        </div>
    );
}
