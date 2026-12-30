// The login page, as zulip/zulip's templates/zerver/login.html.

import "./login_form.css";
import "../controls/text_link.css";

import type {JSX} from "@solidjs/web";
import {For, Show, createSignal, createUniqueId, untrack} from "solid-js";

import {ButtonLink} from "../controls/button.tsx";
import {$t} from "../i18n.ts";
import {SettingsPasswordInput} from "../settings/controls/settings_password_input.tsx";
import {SettingsTextInput} from "../settings/settings_controls.tsx";

import type {CodeStep, ExternalLoginMethod, LoginOptions} from "./login_api.ts";
import {external_login_href, log_in} from "./login_api.ts";
import {LoginButton, LoginCard, LoginErrors, LoginFields, SpectateLink} from "./login_card.tsx";
import {create_login_submission, refusal_errors} from "./login_submission.ts";

function username_label(kind: LoginOptions["username_kind"]): string {
    switch (kind) {
        case "email":
            return $t({defaultMessage: "Email"});
        case "username":
            return $t({defaultMessage: "Username"});
        case "email_or_username":
            return $t({defaultMessage: "Email or username"});
    }
    return kind;
}

function PasswordLogin(props: {
    options: LoginOptions;
    initial_errors: string[];
    on_login: () => void;
    on_code_needed: (step: CodeStep) => void;
    on_forgot_password: (username: string) => void;
}): JSX.Element {
    const username_id = createUniqueId();
    const password_id = createUniqueId();
    const error_id = createUniqueId();
    const [username, set_username] = createSignal("");
    const [password, set_password] = createSignal("");
    const submission = create_login_submission({
        async submit() {
            const result = await log_in(username().trim(), password());
            if (result.kind === "logged_in") {
                props.on_login();
                return [];
            }
            if (result.kind === "code_needed") {
                props.on_code_needed(result.step);
                return [];
            }
            set_password("");
            return refusal_errors(result.errors);
        },
        initial_errors: untrack(() => props.initial_errors),
        retry_field_id: password_id,
    });
    return (
        <form class="login-form" onSubmit={submission.on_submit}>
            <LoginFields wrong={submission.is_refused()}>
                <div class="login-form-field">
                    <label class="login-form-label" for={username_id}>
                        {username_label(props.options.username_kind)}
                    </label>
                    <SettingsTextInput
                        id={username_id}
                        type={props.options.username_kind === "email" ? "email" : "text"}
                        value={username()}
                        on_input={set_username}
                        autocomplete="username"
                        autofocus={true}
                        required={true}
                        error_id={submission.is_refused() ? error_id : undefined}
                    />
                </div>
                <div class="login-form-field">
                    <label class="login-form-label" for={password_id}>
                        {$t({defaultMessage: "Password"})}
                    </label>
                    <SettingsPasswordInput
                        id={password_id}
                        value={password()}
                        on_input={set_password}
                        autocomplete="current-password"
                        required={true}
                        error_id={submission.is_refused() ? error_id : undefined}
                    />
                </div>
            </LoginFields>
            <LoginErrors id={error_id} errors={submission.errors()} />
            <LoginButton pending={submission.pending()}>
                {$t({defaultMessage: "Log in"})}
            </LoginButton>
            <Show when={props.options.can_reset_password}>
                <button
                    type="button"
                    class="text-link text-link-alone login-card-link login-form-forgot"
                    onClick={() => {
                        props.on_forgot_password(username());
                    }}
                >
                    {$t({defaultMessage: "Forgot your password?"})}
                </button>
            </Show>
        </form>
    );
}

function ExternalLogin(props: {
    method: ExternalLoginMethod;
    // The only way to log in, so the page's main button.
    only: boolean;
    // For one of several, whose buttons are side by side.
    short: boolean;
}): JSX.Element {
    const label = (): string =>
        $t(
            {defaultMessage: "Log in with {identity_provider}"},
            {identity_provider: props.method.display_name},
        );
    return (
        <ButtonLink
            variant={props.only ? "primary" : "secondary"}
            class="login-external-method"
            href={external_login_href(props.method, window.location)}
            aria-label={props.short ? label() : undefined}
        >
            <Show when={props.method.icon_url}>
                {(icon_url) => <img class="login-external-method-icon" src={icon_url()} alt="" />}
            </Show>
            <span class="login-external-method-name">
                {props.short ? props.method.display_name : label()}
            </span>
        </ButtonLink>
    );
}

export function LoginForm(props: {
    options: LoginOptions;
    // Why the last attempt ended, if another page ended it.
    initial_errors: string[];
    on_login: () => void;
    on_code_needed: (step: CodeStep) => void;
    on_forgot_password: (username: string) => void;
    on_spectate: () => void;
}): JSX.Element {
    const has_methods = (): boolean =>
        props.options.password_login || props.options.external_methods.length > 0;
    const is_only_method = (): boolean =>
        !props.options.password_login && props.options.external_methods.length === 1;
    return (
        <LoginCard
            realm={props.options.realm}
            title={
                props.options.realm.name === undefined
                    ? $t({defaultMessage: "Log in to Zulip"})
                    : $t(
                          {defaultMessage: "Log in to {realm_name}"},
                          {realm_name: props.options.realm.name},
                      )
            }
            subtitle={
                props.options.realm.description_html === "" ? props.options.realm.url : undefined
            }
            lead={
                <Show when={props.options.realm.description_html}>
                    {(html) => (
                        <div
                            class="login-card-lead login-realm-description"
                            dir="auto"
                            // The server renders and sanitizes the description.
                            // eslint-disable-next-line solid/no-innerhtml
                            innerHTML={html()}
                        />
                    )}
                </Show>
            }
            footer={
                <>
                    <Show when={!has_methods()}>
                        <p class="login-card-footer">
                            {$t({
                                defaultMessage:
                                    "No authentication backends are enabled on this server yet, so it is impossible to log in!",
                            })}
                        </p>
                    </Show>
                    <Show when={props.options.sign_up_url}>
                        {(url) => (
                            <p class="login-card-footer">
                                <a
                                    class="text-link text-link-alone login-card-link"
                                    href={url().href}
                                >
                                    {$t({defaultMessage: "Sign up"})}
                                </a>
                            </p>
                        )}
                    </Show>
                    <Show when={props.options.invite_required}>
                        <p class="login-card-footer">
                            {$t({
                                defaultMessage:
                                    "Don't have an account yet? You need to be invited to join this organization.",
                            })}
                        </p>
                    </Show>
                    <Show when={props.options.spectator_access}>
                        <SpectateLink on_spectate={props.on_spectate} />
                    </Show>
                </>
            }
        >
            <Show when={props.options.password_login}>
                <PasswordLogin
                    options={props.options}
                    initial_errors={props.initial_errors}
                    on_login={props.on_login}
                    on_code_needed={props.on_code_needed}
                    on_forgot_password={props.on_forgot_password}
                />
                <Show when={props.options.external_methods.length > 0}>
                    <p class="login-divider">{$t({defaultMessage: "or"})}</p>
                </Show>
            </Show>
            <Show when={props.options.external_methods.length > 0}>
                <div class="login-external-methods">
                    <For each={props.options.external_methods}>
                        {(method) => (
                            <ExternalLogin
                                method={method}
                                only={is_only_method()}
                                short={props.options.external_methods.length > 1}
                            />
                        )}
                    </For>
                </div>
            </Show>
        </LoginCard>
    );
}
