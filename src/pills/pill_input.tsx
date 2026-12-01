// A pill for each chosen item, and an input that suggests more, as
// the web app's input_pill.ts with a pill_typeahead.ts typeahead.
// Enter or Tab picks the highlighted suggestion, and Backspace in the
// empty input removes the last pill. Suggestions show while the input
// has the focus; for an empty input, only where get_suggestions gives
// some, as the web app's channel pills do, and then Tab moves on
// rather than picks.

import "./pill_input.css";

import type {JSX} from "@solidjs/web";
import {For, Show, createMemo, createSignal, createUniqueId} from "solid-js";

import {$t} from "../i18n.ts";
import {CloseIcon} from "../icons.tsx";
import {
    TypeaheadList,
    create_typeahead_navigation,
    typeahead_option_id,
} from "../typeahead/typeahead_list.tsx";

export type Pill = {
    // Unique among the pills, such as "user:8".
    key: string;
    name: string;
    // The pill's image or icon, before its name.
    image: () => JSX.Element;
    class?: string;
    // Data attributes, such as data-user-id.
    data?: Record<string, string>;
};

export function PillInput<T>(props: {
    pills: readonly Pill[];
    on_remove: (index: number) => void;
    // The suggestions for what is typed.
    get_suggestions: (query: string) => readonly T[];
    on_choose: (item: T) => void;
    render_suggestion: (item: T) => JSX.Element;
    suggestions_label: string;
    placeholder: string;
    label: string;
    disabled?: boolean | undefined;
    id?: string | undefined;
}): JSX.Element {
    const list_id = createUniqueId();
    const [query, set_query] = createSignal("");
    const [open, set_open] = createSignal(false);
    let input: HTMLInputElement | undefined;

    const suggestions = createMemo(() => (open() ? props.get_suggestions(query()) : []));
    const navigation = create_typeahead_navigation(suggestions);
    const shown = (): boolean => suggestions().length > 0;

    function choose(item: T): void {
        props.on_choose(item);
        set_query("");
        input!.value = "";
        input!.focus();
    }

    function on_keydown(event: KeyboardEvent): void {
        if (event.key === "Tab" && query().trim() === "") {
            set_open(false);
            return;
        }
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
                    set_open(false);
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
        if (event.key === "Backspace" && input!.value === "" && props.pills.length > 0) {
            props.on_remove(props.pills.length - 1);
        }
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
                <For each={props.pills} keyed={(pill) => pill.key}>
                    {(pill, index) => (
                        <span
                            class={["member-pill", pill().class]}
                            role="listitem"
                            {...pill().data}
                        >
                            {pill().image()}
                            <span class="member-pill-name">{pill().name}</span>
                            <Show when={props.disabled !== true}>
                                <button
                                    type="button"
                                    class="member-pill-remove"
                                    aria-label={$t(
                                        {defaultMessage: "Remove {name}"},
                                        {name: pill().name},
                                    )}
                                    onClick={() => {
                                        props.on_remove(index());
                                    }}
                                >
                                    <CloseIcon class="member-pill-remove-icon" />
                                </button>
                            </Show>
                        </span>
                    )}
                </For>
            </span>
            <TypeaheadList
                id={list_id}
                label={props.suggestions_label}
                items={suggestions()}
                navigation={navigation}
                on_select={choose}
                placement="below"
                render_item={props.render_suggestion}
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
                    placeholder={props.pills.length === 0 ? props.placeholder : ""}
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
                        set_open(true);
                    }}
                    onFocus={() => {
                        set_open(true);
                    }}
                    onKeyDown={on_keydown}
                    onBlur={() => {
                        set_open(false);
                    }}
                />
            </Show>
        </div>
    );
}
