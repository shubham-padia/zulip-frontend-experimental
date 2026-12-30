// Asking for an email to choose a new password, as zulip/zulip's
// templates/zerver/reset.html and reset_emailed.html. The link in the
// email opens the server's own page.

import type {JSX} from "@solidjs/web";
import {Show, createSignal, createUniqueId, flush, untrack} from "solid-js";

import {$t} from "../i18n.ts";
import {SettingsTextInput} from "../settings/settings_controls.tsx";

import type {LoginRealm} from "./login_api.ts";
import {request_password_reset} from "./login_api.ts";
import {BackToLogin, LoginButton, LoginCard, LoginErrors, LoginFields} from "./login_card.tsx";
import {LoginProblem, create_login_submission, refusal_errors} from "./login_submission.ts";

export function PasswordResetForm(props: {
    realm: LoginRealm;
    // What the user typed on the login page.
    initial_email: string;
    on_back: () => void;
}): JSX.Element {
    const email_id = createUniqueId();
    const error_id = createUniqueId();
    const [email, set_email] = createSignal(untrack(() => props.initial_email));
    const [sent, set_sent] = createSignal(false);
    const submission = create_login_submission({
        async submit() {
            const result = await request_password_reset(email().trim());
            switch (result.kind) {
                case "sent":
                    set_sent(true);
                    flush();
                    // The form has gone, with the focus in it.
                    document.querySelector<HTMLElement>(".login-card-link")?.focus();
                    return [];
                case "rate_limited":
                    throw new LoginProblem(
                        $t({
                            defaultMessage:
                                "You have exceeded the limit for how often a user can perform this action.",
                        }),
                    );
                case "refused":
                    return refusal_errors(result.errors);
            }
            return result;
        },
        retry_field_id: email_id,
    });
    return (
        <LoginCard
            realm={props.realm}
            title={
                sent()
                    ? $t({defaultMessage: "Password reset sent!"})
                    : $t({defaultMessage: "Reset your password"})
            }
            lead={
                <p class="login-card-lead" role={sent() ? "status" : undefined}>
                    {sent()
                        ? $t({
                              defaultMessage:
                                  "Check your email in a few minutes to finish the process.",
                          })
                        : $t({
                              defaultMessage:
                                  "Forgot your password? No problem, we'll send a link to reset your password to the email you signed up with.",
                          })}
                </p>
            }
            footer={<BackToLogin on_back={props.on_back} />}
        >
            <Show when={!sent()}>
                <form class="login-form" onSubmit={submission.on_submit}>
                    <LoginFields wrong={submission.is_refused()}>
                        <div class="login-form-field">
                            <label class="login-form-label" for={email_id}>
                                {$t({defaultMessage: "Email"})}
                            </label>
                            <SettingsTextInput
                                id={email_id}
                                type="email"
                                value={email()}
                                on_input={set_email}
                                maxlength={100}
                                autocomplete="email"
                                autofocus={true}
                                required={true}
                                error_id={submission.is_refused() ? error_id : undefined}
                            />
                        </div>
                    </LoginFields>
                    <LoginErrors id={error_id} errors={submission.errors()} />
                    <LoginButton pending={submission.pending()}>
                        {$t({defaultMessage: "Send reset link"})}
                    </LoginButton>
                </form>
            </Show>
        </LoginCard>
    );
}
