// The field that filters the list below it, as Inbox and Recent have
// above theirs: a search icon, the text, and a button to clear it.

import "./filter_field.css";

import type {JSX} from "@solidjs/web";
import {Show} from "solid-js";

import {$t} from "../i18n.ts";
import {CloseIcon, SearchIcon} from "../icons.tsx";

import {IconButton} from "./icon_button.tsx";

export function FilterField(props: {
    value: string;
    placeholder: string;
    label: string;
    class?: string;
    on_input: (value: string) => void;
}): JSX.Element {
    let input: HTMLInputElement | undefined;
    return (
        <div class={["filter-field", props.class]}>
            <SearchIcon class="filter-field-icon" />
            <input
                ref={(element) => {
                    input = element;
                }}
                type="text"
                class="filter-field-input"
                data-nav-tool=""
                value={props.value}
                placeholder={props.placeholder}
                aria-label={props.label}
                autocomplete="off"
                onInput={(event) => {
                    props.on_input(event.currentTarget.value);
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
