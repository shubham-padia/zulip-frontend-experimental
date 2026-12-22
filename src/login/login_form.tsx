// The login page, as zulip/zulip's templates/zerver/login.html.

import "./login_form.css";

import type {JSX} from "@solidjs/web";
import {For, Show, createSignal, createUniqueId} from "solid-js";

import {$t} from "../i18n.ts";
import {SettingsPasswordInput} from "../settings/controls/settings_password_input.tsx";
import {SettingsTextInput} from "../settings/settings_controls.tsx";

import type {ExternalLoginMethod, LoginOptions} from "./login_api.ts";
import {external_login_href, log_in} from "./login_api.ts";
import {LoginCard, LoginErrors} from "./login_card.tsx";
import {create_login_submission} from "./login_submission.ts";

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

function PasswordLogin(props: {options: LoginOptions; on_login: () => void}): JSX.Element {
    const username_id = createUniqueId();
    const password_id = createUniqueId();
    const [username, set_username] = createSignal("");
    const [password, set_password] = createSignal("");
    const submission = create_login_submission(async () => {
        const result = await log_in(username().trim(), password());
        if (result.kind === "logged_in") {
            props.on_login();
            return [];
        }
        if (result.errors.length === 0) {
            throw new Error("The server gave no reason.");
        }
        return result.errors;
    });
    return (
        <form class="login-form" onSubmit={submission.on_submit}>
            <LoginErrors errors={submission.errors()} />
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
    );
}

function ExternalLogin(props: {method: ExternalLoginMethod}): JSX.Element {
    return (
        <a
            class="login-card-button login-external-method"
            href={external_login_href(props.method, window.location)}
        >
            <Show when={props.method.icon_url}>
                {(icon_url) => <img class="login-external-method-icon" src={icon_url()} alt="" />}
            </Show>
            {$t(
                {defaultMessage: "Log in with {identity_provider}"},
                {identity_provider: props.method.display_name},
            )}
        </a>
    );
}

export function LoginForm(props: {options: LoginOptions; on_login: () => void}): JSX.Element {
    const has_methods = (): boolean =>
        props.options.password_login || props.options.external_methods.length > 0;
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
            subtitle={props.options.realm.url}
        >
            <Show when={props.options.realm.description_html}>
                {(html) => (
                    // The server renders and sanitizes the description.
                    // eslint-disable-next-line solid/no-innerhtml
                    <div class="login-realm-description" innerHTML={html()} />
                )}
            </Show>
            <Show
                when={has_methods()}
                fallback={
                    <p class="login-hint">
                        {$t({
                            defaultMessage:
                                "No authentication backends are enabled on this server yet, so it is impossible to log in!",
                        })}
                    </p>
                }
            >
                <Show when={props.options.password_login}>
                    <PasswordLogin options={props.options} on_login={props.on_login} />
                </Show>
                <Show when={props.options.external_methods.length > 0}>
                    <Show when={props.options.password_login}>
                        <p class="login-divider">{$t({defaultMessage: "or"})}</p>
                    </Show>
                    <div class="login-external-methods">
                        <For each={props.options.external_methods}>
                            {(method) => <ExternalLogin method={method} />}
                        </For>
                    </div>
                </Show>
            </Show>
            <Show when={props.options.sign_up_url}>
                {(url) => (
                    <p class="login-hint">
                        <a class="login-card-link" href={url().href}>
                            {$t({defaultMessage: "Sign up"})}
                        </a>
                    </p>
                )}
            </Show>
            <Show when={props.options.invite_required}>
                <p class="login-hint">
                    {$t({
                        defaultMessage:
                            "Don't have an account yet? You need to be invited to join this organization.",
                    })}
                </p>
            </Show>
        </LoginCard>
    );
}
