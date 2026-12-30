// A labelled text field of the dialogs and forms that add to an
// organization's lists.

import "../sections/org_lists.css";

import type {JSX} from "@solidjs/web";
import {createUniqueId} from "solid-js";

import {NotedField} from "../../controls/noted_field.tsx";
import {SettingsTextInput} from "../settings_controls.tsx";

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
    const error_id = createUniqueId();
    const id = (): string => props.id ?? own_id;
    return (
        <>
            <label class="org-list-dialog-label" for={id()}>
                {props.label}
            </label>
            <NotedField
                kind="error"
                note_id={error_id}
                has_note={props.error !== undefined}
                note={props.error}
            >
                <SettingsTextInput
                    id={id()}
                    error_id={props.error === undefined ? undefined : error_id}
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
            </NotedField>
        </>
    );
}
