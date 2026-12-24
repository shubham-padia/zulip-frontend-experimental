// A filter of the left sidebar or of its direct messages: a field
// whose keys also move a cursor through the rows below it.

import "../controls/filter_field.css";

import type {JSX} from "@solidjs/web";
import {Show} from "solid-js";

import {SearchIcon} from "../icons.tsx";

import {FilterClearButton} from "./filter_clear_button.tsx";
import "./left_sidebar.css";

export function SidebarFilter(props: {
    input_ref: (element: HTMLInputElement) => void;
    class?: string;
    placeholder: string;
    label: string;
    // The hotkey that focuses the field, for a tooltip.
    hotkey?: string;
    text: string;
    on_input: (text: string) => void;
    on_focus: (text: string) => void;
    on_blur: () => void;
    // Handles the cursor's keys, and gives whether the key was one.
    handle_key: (event: KeyboardEvent) => boolean;
}): JSX.Element {
    let input: HTMLInputElement | undefined;
    return (
        <label class="filter-field left-sidebar-filter">
            <SearchIcon class="filter-field-icon" />
            <input
                ref={(element) => {
                    input = element;
                    props.input_ref(element);
                }}
                type="text"
                class={["filter-field-input left-sidebar-filter-input", props.class]}
                placeholder={props.placeholder}
                aria-label={props.label}
                data-tooltip={props.hotkey === undefined ? undefined : props.label}
                data-tooltip-hotkey={props.hotkey}
                autocomplete="off"
                value={props.text}
                onInput={(event) => {
                    props.on_input(event.currentTarget.value);
                }}
                onFocus={(event) => {
                    props.on_focus(event.currentTarget.value);
                }}
                onBlur={() => {
                    props.on_blur();
                }}
                onKeyDown={(event) => {
                    // As in Zulip, Esc clears the filter and leaves it.
                    if (!props.handle_key(event) && event.key === "Escape") {
                        event.preventDefault();
                        event.stopPropagation();
                        props.on_input("");
                        event.currentTarget.blur();
                    }
                }}
            />
            <Show when={props.text !== ""}>
                <FilterClearButton
                    on_clear={() => {
                        input?.focus();
                        props.on_input("");
                    }}
                />
            </Show>
        </label>
    );
}
