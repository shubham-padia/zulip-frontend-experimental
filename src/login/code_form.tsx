// The second step of logging in with two-factor authentication: the
// code from the user's authenticator app, text message or call, or one
// of the backup codes they keep.

import type {JSX} from "@solidjs/web";
import {For, Show, createSignal, createUniqueId, untrack} from "solid-js";

import {Button} from "../controls/button.tsx";
import {$t} from "../i18n.ts";
import {SettingsTextInput} from "../settings/settings_controls.tsx";

import type {CodeStep, LoginRealm} from "./login_api.ts";
import {choose_code_alternative, send_login_code} from "./login_api.ts";
import {BackToLogin, LoginButton, LoginCard, LoginErrors, LoginFields} from "./login_card.tsx";
import {create_login_submission, refusal_errors} from "./login_submission.ts";

export function CodeForm(props: {
    realm: LoginRealm;
    step: CodeStep;
    on_login: () => void;
    // The server asks for another code.
    on_step: (step: CodeStep) => void;
    // The server starts over with the password, for these reasons.
    on_refused: (errors: string[]) => void;
    on_back: () => void;
}): JSX.Element {
    const code_id = createUniqueId();
    const error_id = createUniqueId();
    const [code, set_code] = createSignal("");
    const is_backup = (): boolean => props.step.name === "backup";
    const submission = create_login_submission({
        async submit(submitter) {
            const step = untrack(() => props.step);
            const alternative = step.alternatives.find(
                ({name, value}) =>
                    submitter instanceof HTMLButtonElement &&
                    submitter.name === name &&
                    submitter.value === value,
            );
            const result =
                alternative === undefined
                    ? await send_login_code(step, code().replaceAll(/\s/g, ""))
                    : await choose_code_alternative(step, alternative);
            if (result.kind === "logged_in") {
                props.on_login();
                return [];
            }
            if (result.kind === "refused") {
                props.on_refused(refusal_errors(result.errors));
                return [];
            }
            set_code("");
            props.on_step(result.step);
            document.querySelector<HTMLElement>(`#${CSS.escape(code_id)}`)?.focus();
            return alternative === undefined ? refusal_errors(result.errors) : result.errors;
        },
        retry_field_id: code_id,
    });
    return (
        <LoginCard
            realm={props.realm}
            title={$t({defaultMessage: "Two factor authentication"})}
            subtitle={props.realm.url}
            footer={<BackToLogin on_back={props.on_back} />}
        >
            <form class="login-form" onSubmit={submission.on_submit}>
                <Show when={props.step.instructions}>
                    {(instructions) => <p class="login-form-text">{instructions()}</p>}
                </Show>
                <LoginFields wrong={submission.is_refused()}>
                    <div class="login-form-field">
                        <label class="login-form-label" for={code_id}>
                            {is_backup()
                                ? $t({defaultMessage: "Backup token"})
                                : $t({defaultMessage: "Authentication code"})}
                        </label>
                        <SettingsTextInput
                            id={code_id}
                            value={code()}
                            on_input={set_code}
                            autocomplete="one-time-code"
                            inputmode={is_backup() ? "text" : "numeric"}
                            autofocus={true}
                            required={true}
                            invalid={submission.is_refused()}
                            error_id={error_id}
                        />
                    </div>
                </LoginFields>
                <LoginErrors id={error_id} errors={submission.errors()} />
                <LoginButton pending={submission.pending()}>
                    {$t({defaultMessage: "Log in"})}
                </LoginButton>
                {/* After the button that Enter presses. */}
                <For each={props.step.alternatives}>
                    {(alternative) => (
                        <Button
                            type="submit"
                            variant="secondary"
                            name={alternative.name}
                            value={alternative.value}
                            formnovalidate={true}
                            disabled={submission.pending()}
                        >
                            {alternative.label}
                        </Button>
                    )}
                </For>
            </form>
        </LoginCard>
    );
}
