// The second step of logging in with two-factor authentication: the
// code from the user's authenticator app, text message or call.

import type {JSX} from "@solidjs/web";
import {createSignal, createUniqueId, untrack} from "solid-js";

import {$t} from "../i18n.ts";
import {SettingsTextInput} from "../settings/settings_controls.tsx";

import type {CodeStep, LoginRealm} from "./login_api.ts";
import {send_login_code} from "./login_api.ts";
import {BackToLogin, LoginCard, LoginErrors} from "./login_card.tsx";
import {create_login_submission, refusal_errors} from "./login_submission.ts";

export function CodeForm(props: {
    realm: LoginRealm;
    step: CodeStep;
    on_login: () => void;
    // The server starts over with the password, for these reasons.
    on_refused: (errors: string[]) => void;
    on_back: () => void;
}): JSX.Element {
    const code_id = createUniqueId();
    const [code, set_code] = createSignal("");
    const submission = create_login_submission(async () => {
        const result = await send_login_code(
            untrack(() => props.step),
            code().replaceAll(/\s/g, ""),
        );
        if (result.kind === "logged_in") {
            props.on_login();
            return [];
        }
        const errors = refusal_errors(result.errors);
        if (result.kind === "refused") {
            props.on_refused(errors);
            return [];
        }
        set_code("");
        return errors;
    });
    return (
        <LoginCard
            realm={props.realm}
            title={$t({defaultMessage: "Two-factor authentication"})}
            subtitle={props.realm.url}
        >
            <form class="login-form" onSubmit={submission.on_submit}>
                <LoginErrors errors={submission.errors()} />
                <div class="login-form-field">
                    <label class="login-form-label" for={code_id}>
                        {$t({defaultMessage: "Authentication code"})}
                    </label>
                    <SettingsTextInput
                        id={code_id}
                        value={code()}
                        on_input={set_code}
                        autocomplete="one-time-code"
                        inputmode="numeric"
                        autofocus={true}
                        required={true}
                    />
                </div>
                <button
                    type="submit"
                    class="login-card-button login-card-button-primary"
                    disabled={submission.pending()}
                >
                    {$t({defaultMessage: "Log in"})}
                </button>
            </form>
            <BackToLogin on_back={props.on_back} />
        </LoginCard>
    );
}
