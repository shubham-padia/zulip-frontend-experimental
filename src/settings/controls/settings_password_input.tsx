// A password field with a button that shows or hides the password,
// as the web app's password_visibility_toggle (common.ts,
// Apache-2.0).

import "../../controls/field.css";
import "./settings_password_input.css";

import type {JSX} from "@solidjs/web";
import {Show, createSignal} from "solid-js";

import {IconButton} from "../../controls/icon_button.tsx";
import {$t} from "../../i18n.ts";
import {EyeIcon, EyeOffIcon} from "../../icons.tsx";

export function SettingsPasswordInput(props: {
    id: string;
    value: string;
    on_input: (value: string) => void;
    autocomplete: "current-password" | "new-password";
    autofocus?: boolean;
    required?: boolean;
    // As SettingsTextInput's.
    invalid?: boolean;
    error_id?: string;
}): JSX.Element {
    const [visible, set_visible] = createSignal(false);
    return (
        <span class="settings-password-input">
            <input
                ref={(element) => {
                    if (props.autofocus === true) {
                        queueMicrotask(() => {
                            element.focus();
                        });
                    }
                }}
                id={props.id}
                type={visible() ? "text" : "password"}
                class="field-input settings-text-input settings-password-input-field"
                value={props.value}
                autocomplete={props.autocomplete}
                spellcheck="false"
                required={props.required}
                aria-invalid={props.invalid === true ? "true" : undefined}
                aria-describedby={props.invalid === true ? props.error_id : undefined}
                onInput={(event) => {
                    props.on_input(event.currentTarget.value);
                }}
            />
            <IconButton
                class="settings-password-input-toggle"
                label={
                    visible()
                        ? $t({defaultMessage: "Hide password"})
                        : $t({defaultMessage: "Show password"})
                }
                icon={(icon) => (
                    <Show when={visible()} fallback={<EyeOffIcon class={icon.class} />}>
                        <EyeIcon class={icon.class} />
                    </Show>
                )}
                aria-pressed={visible() ? "true" : "false"}
                onClick={() => {
                    set_visible(!visible());
                }}
            />
        </span>
    );
}
