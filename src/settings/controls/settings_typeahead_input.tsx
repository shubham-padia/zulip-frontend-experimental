// A settings text field that suggests values while the user types, or
// after a click, and takes any other text too.

import "../../controls/field.css";
import "./settings_typeahead_input.css";

import type {JSX} from "@solidjs/web";
import {createMemo, createSignal, createUniqueId} from "solid-js";

import {MatchedText} from "../../typeahead/matched_text.tsx";
import {
    TypeaheadList,
    create_typeahead_navigation,
    typeahead_option_id,
} from "../../typeahead/typeahead_list.tsx";

export function SettingsTypeaheadInput(props: {
    id: string;
    value: string;
    placeholder?: string;
    class?: string;
    // Names the list for screen readers.
    list_label: string;
    // Called only while the list may show.
    get_suggestions: (query: string) => {value: string; label: string}[];
    on_input: (value: string) => void;
}): JSX.Element {
    const list_id = createUniqueId();
    const [open, set_open] = createSignal(false);
    const suggestions = createMemo(() => (open() ? props.get_suggestions(props.value) : []));
    const navigation = create_typeahead_navigation(suggestions);
    function select(index: number): void {
        const suggestion = suggestions()[index];
        if (suggestion !== undefined) {
            props.on_input(suggestion.value);
        }
        set_open(false);
    }
    return (
        <div class="settings-typeahead-field">
            <input
                id={props.id}
                type="text"
                class={["field-input settings-text-input", props.class]}
                role="combobox"
                aria-autocomplete="list"
                aria-controls={list_id}
                aria-expanded={suggestions().length > 0 ? "true" : "false"}
                aria-activedescendant={
                    suggestions().length > 0
                        ? typeahead_option_id(list_id, navigation.active_index())
                        : undefined
                }
                autocomplete="off"
                placeholder={props.placeholder}
                value={props.value}
                onInput={(event) => {
                    props.on_input(event.currentTarget.value);
                    set_open(true);
                }}
                onClick={() => {
                    set_open(true);
                }}
                onBlur={() => {
                    set_open(false);
                }}
                onKeyDown={(event) => {
                    switch (navigation.handle_key(event)) {
                        case "select":
                            // Tab also goes on to the next field.
                            if (event.key !== "Tab") {
                                event.preventDefault();
                            }
                            select(navigation.active_index());
                            break;
                        case "moved":
                            event.preventDefault();
                            break;
                        case "close":
                            // The settings stay open.
                            event.preventDefault();
                            event.stopPropagation();
                            set_open(false);
                            break;
                        case undefined:
                            break;
                    }
                }}
            />
            <TypeaheadList
                id={list_id}
                label={props.list_label}
                items={suggestions()}
                query={props.value}
                navigation={navigation}
                on_select={(_suggestion, index) => {
                    select(index);
                }}
                render_item={(suggestion) => (
                    <span class="typeahead-item-content">
                        <MatchedText text={suggestion.label} />
                    </span>
                )}
                placement="below"
            />
        </div>
    );
}
