// The field that filters the list below it, as Inbox and Recent have
// above theirs: a search icon, the text, and a button to clear it. Esc
// clears it too, before a second one closes what it is in.

import "./filter_field.css";

import type {JSX} from "@solidjs/web";
import {Show} from "solid-js";

import {$t} from "../i18n.ts";
import {CloseIcon, SearchIcon} from "../icons.tsx";
import {text_after_paste} from "../pills/pill_text.ts";
import {is_escape_press} from "../popovers/menu_keys.ts";

import {IconButton} from "./icon_button.tsx";

export type FilterFieldListbox = {
    id: string;
    // The option that Enter chooses, if there is one.
    active_option_id: string | undefined;
    // Without them, what is around the field takes the keys, or does
    // not need to know.
    on_key_down?: (event: KeyboardEvent) => void;
    on_focus_change?: (is_focused: boolean) => void;
};

export function FilterField(props: {
    value: string;
    placeholder: string;
    label: string;
    class?: JSX.ClassValue;
    input_class?: string | undefined;
    input_ref?: ((element: HTMLInputElement) => void) | undefined;
    on_input: (value: string) => void;
    on_enter?: (() => void) | undefined;
    // For a list whose options the keys choose from here.
    listbox?: FilterFieldListbox | undefined;
    // Where Esc leaves the field, and what the text found stays.
    keeps_text_on_escape?: boolean;
    // Takes the text after a paste of several lines, which the field
    // itself would join without a space.
    on_paste_lines?: ((value: string) => void) | undefined;
}): JSX.Element {
    let input: HTMLInputElement | undefined;
    return (
        <div
            class={["filter-field", props.class]}
            // A press beside the text, on the icon or a button, leaves
            // the keys with the field. Losing the focus would also close
            // the list that the field is in.
            onMouseDown={(event) => {
                if (event.target !== input) {
                    event.preventDefault();
                    input?.focus();
                }
            }}
        >
            <SearchIcon class="filter-field-icon" />
            <input
                ref={(element) => {
                    input = element;
                    props.input_ref?.(element);
                }}
                type="text"
                class={["filter-field-input", props.input_class]}
                data-nav-tool=""
                value={props.value}
                placeholder={props.placeholder}
                aria-label={props.label}
                autocomplete="off"
                spellcheck="false"
                role={props.listbox === undefined ? undefined : "combobox"}
                aria-autocomplete={props.listbox === undefined ? undefined : "list"}
                aria-expanded={props.listbox === undefined ? undefined : "true"}
                aria-controls={props.listbox?.id}
                aria-activedescendant={props.listbox?.active_option_id}
                onFocus={() => {
                    props.listbox?.on_focus_change?.(true);
                }}
                onBlur={() => {
                    props.listbox?.on_focus_change?.(false);
                }}
                onInput={(event) => {
                    props.on_input(event.currentTarget.value);
                }}
                onPaste={(event) => {
                    const text = text_after_paste(event);
                    if (props.on_paste_lines !== undefined && text?.includes("\n") === true) {
                        event.preventDefault();
                        props.on_paste_lines(text);
                    }
                }}
                onKeyDown={(event) => {
                    if (
                        is_escape_press(event) &&
                        !event.isComposing &&
                        props.value !== "" &&
                        props.keeps_text_on_escape !== true
                    ) {
                        event.preventDefault();
                        event.stopPropagation();
                        props.on_input("");
                        return;
                    }
                    props.listbox?.on_key_down?.(event);
                    if (
                        props.on_enter !== undefined &&
                        event.key === "Enter" &&
                        !event.isComposing
                    ) {
                        event.preventDefault();
                        props.on_enter();
                    }
                }}
            />
            <Show when={props.value !== ""}>
                <IconButton
                    class="filter-field-clear"
                    label={$t({defaultMessage: "Clear filter"})}
                    icon={CloseIcon}
                    size="small"
                    // Its Enter chooses nothing from the list.
                    onKeyDown={(event) => {
                        if (event.key === "Enter") {
                            event.stopPropagation();
                        }
                    }}
                    onClick={() => {
                        props.on_input("");
                        input?.focus();
                    }}
                />
            </Show>
        </div>
    );
}
