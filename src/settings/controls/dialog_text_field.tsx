// A labelled text field of the dialogs and forms that add to an
// organization's lists.

import "../sections/org_lists.css";

import type {JSX} from "@solidjs/web";
import {Show, createUniqueId} from "solid-js";

import {SettingsFieldError, SettingsTextInput} from "../settings_controls.tsx";

export function DialogTextField(props: {
    // Only where something else refers to it.
    id?: string;
    label: string;
    value: string;
    placeholder?: string;
    maxlength?: number;
    disabled?: boolean;
    // For patterns and URL templates.
    monospace?: boolean;
    // For where the user starts, if that is not the first field.
    autofocus?: boolean;
    error?: string | undefined;
    on_input: (value: string) => void;
}): JSX.Element {
    const own_id = createUniqueId();
    const id = (): string => props.id ?? own_id;
    return (
        <>
            <label class="org-list-dialog-label" for={id()}>
                {props.label}
            </label>
            <SettingsTextInput
                id={id()}
                class={
                    props.monospace === true
                        ? "org-list-dialog-input org-list-monospace-input"
                        : "org-list-dialog-input"
                }
                value={props.value}
                {...(props.placeholder !== undefined && {placeholder: props.placeholder})}
                {...(props.maxlength !== undefined && {maxlength: props.maxlength})}
                disabled={props.disabled === true}
                autofocus={props.autofocus === true}
                on_input={props.on_input}
            />
            <Show when={props.error}>
                {(error) => <SettingsFieldError>{error()}</SettingsFieldError>}
            </Show>
        </>
    );
}
