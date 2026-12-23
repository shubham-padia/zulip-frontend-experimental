// Asking for an email to choose a new password, as zulip/zulip's
// templates/zerver/reset.html and reset_emailed.html. The link in the
// email opens the server's own page.

import type {JSX} from "@solidjs/web";
import {Show, createSignal, createUniqueId, untrack} from "solid-js";

import {Button} from "../controls/button.tsx";
import {$t} from "../i18n.ts";
import {SettingsTextInput} from "../settings/settings_controls.tsx";

import type {LoginRealm} from "./login_api.ts";
import {request_password_reset} from "./login_api.ts";
import {BackToLogin, LoginCard, LoginErrors} from "./login_card.tsx";
import {create_login_submission, refusal_errors} from "./login_submission.ts";

export function PasswordResetForm(props: {
    realm: LoginRealm;
    // What the user typed on the login page.
    initial_email: string;
    on_back: () => void;
}): JSX.Element {
    const email_id = createUniqueId();
    const [email, set_email] = createSignal(untrack(() => props.initial_email));
    const [sent, set_sent] = createSignal(false);
    const submission = create_login_submission({
        async submit() {
            const result = await request_password_reset(email().trim());
            switch (result.kind) {
                case "sent":
                    set_sent(true);
                    return [];
                case "rate_limited":
                    return [
                        $t({
                            defaultMessage:
                                "You have exceeded the limit for how often a user can perform this action.",
                        }),
                    ];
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
        >
            <Show
                when={!sent()}
                fallback={
                    <p class="login-card-lead" role="status">
                        {$t({
                            defaultMessage:
                                "Check your email in a few minutes to finish the process.",
                        })}
                    </p>
                }
            >
                <p class="login-card-lead">
                    {$t({
                        defaultMessage:
                            "Forgot your password? No problem, we'll send a link to reset your password to the email you signed up with.",
                    })}
                </p>
                <form class="login-form" onSubmit={submission.on_submit}>
                    <LoginErrors errors={submission.errors()} />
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
                        />
                    </div>
                    <Button type="submit" variant="primary" disabled={submission.pending()}>
                        {$t({defaultMessage: "Send reset link"})}
                    </Button>
                </form>
            </Show>
            <BackToLogin on_back={props.on_back} />
        </LoginCard>
    );
}
