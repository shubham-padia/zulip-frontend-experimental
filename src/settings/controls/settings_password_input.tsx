// A password field with a button that shows or hides the password,
// as the web app's password_visibility_toggle (common.ts,
// Apache-2.0).

import "./settings_password_input.css";

import type {JSX} from "@solidjs/web";
import {createSignal} from "solid-js";

import {$t} from "../../i18n.ts";
import {EyeIcon, EyeOffIcon} from "../../icons.tsx";

export function SettingsPasswordInput(props: {
    id: string;
    value: string;
    on_input: (value: string) => void;
    autocomplete: "current-password" | "new-password";
    autofocus?: boolean;
    required?: boolean;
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
                class="settings-text-input settings-password-input-field"
                value={props.value}
                autocomplete={props.autocomplete}
                spellcheck="false"
                required={props.required}
                onInput={(event) => {
                    props.on_input(event.currentTarget.value);
                }}
            />
            <button
                type="button"
                class="settings-password-input-toggle"
                aria-label={
                    visible()
                        ? $t({defaultMessage: "Hide password"})
                        : $t({defaultMessage: "Show password"})
                }
                data-tooltip={
                    visible()
                        ? $t({defaultMessage: "Hide password"})
                        : $t({defaultMessage: "Show password"})
                }
                aria-pressed={visible() ? "true" : "false"}
                onClick={() => {
                    set_visible(!visible());
                }}
            >
                {visible() ? (
                    <EyeIcon class="settings-password-input-icon" />
                ) : (
                    <EyeOffIcon class="settings-password-input-icon" />
                )}
            </button>
        </span>
    );
}
