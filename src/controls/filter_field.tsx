// The field that filters the list below it, as Inbox and Recent have
// above theirs: a search icon, the text, and a button to clear it.

import "./filter_field.css";

import type {JSX} from "@solidjs/web";
import {Show} from "solid-js";

import {$t} from "../i18n.ts";
import {CloseIcon, SearchIcon} from "../icons.tsx";
import {text_after_paste} from "../pills/pill_text.ts";

import {IconButton} from "./icon_button.tsx";

export function FilterField(props: {
    value: string;
    placeholder: string;
    label: string;
    class?: JSX.ClassValue;
    input_class?: string | undefined;
    input_ref?: ((element: HTMLInputElement) => void) | undefined;
    on_input: (value: string) => void;
    on_enter?: (() => void) | undefined;
    // Takes the text after a paste of several lines, which the field
    // itself would join without a space.
    on_paste_lines?: ((value: string) => void) | undefined;
}): JSX.Element {
    let input: HTMLInputElement | undefined;
    return (
        <div class={["filter-field", props.class]}>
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
                    onClick={() => {
                        props.on_input("");
                        input?.focus();
                    }}
                />
            </Show>
        </div>
    );
}
