// The dialogs of the account settings: changing the email or the
// password, the API key, and deactivating the account.

import type {JSX} from "@solidjs/web";
import {Show, createMemo, createSignal, createUniqueId, onSettled} from "solid-js";
import * as z from "zod/mini";

import {ApiError} from "../../api/client.ts";
import {ButtonLink} from "../../controls/button.tsx";
import {create_form_value} from "../../forms/form_value.ts";
import {$t} from "../../i18n.ts";
import {text_file_url} from "../../links.ts";
import {use_app} from "../../state/app_context.ts";
import {is_only_owner} from "../../state/permissions.ts";
import {$t_jsx} from "../../t_jsx.tsx";
import {
    deactivate_own_user,
    fetch_api_key,
    regenerate_api_key,
    update_user_settings,
} from "../api/account.ts";
import {SettingsCopyButton} from "../controls/settings_copy_button.tsx";
import {SettingsDialog} from "../controls/settings_dialog.tsx";
import {SettingsPasswordInput} from "../controls/settings_password_input.tsx";
import type {PasswordQuality, PasswordRules} from "../password_quality.ts";
import {SettingsField, SettingsSelect, SettingsTextInput} from "../settings_controls.tsx";
import {read_setting, read_user_setting} from "../settings_data.ts";
import {email_address_visibility_options} from "../user_settings_fields.ts";

import {delivery_email} from "./account_data.ts";
import {zuliprc_content} from "./bots_data.ts";

// An error to show in a dialog, for a check made before the request.
function input_error(message: string): ApiError {
    return new ApiError({msg: message, code: "BAD_REQUEST", http_status: 0});
}

export function ChangeEmailDialog(props: {
    on_close: () => void;
    on_sent: (email: string) => void;
}): JSX.Element {
    const {state, account} = use_app();
    const id = createUniqueId();
    const [email, set_email] = create_form_value(() => delivery_email(state));
    return (
        <SettingsDialog
            title={$t({defaultMessage: "Change email"})}
            submit_label={$t({defaultMessage: "Change"})}
            submit_disabled={email().trim() === "" || email() === delivery_email(state)}
            on_submit={async () => {
                await update_user_settings(account, {email: email().trim()});
                props.on_sent(email().trim());
            }}
            on_close={props.on_close}
        >
            <p class="settings-dialog-text">
                {$t({
                    defaultMessage:
                        "You will receive a confirmation email at the new address you enter.",
                })}
            </p>
            <label class="settings-dialog-label" for={id}>
                {$t({defaultMessage: "New email"})}
            </label>
            <input
                ref={(element) => {
                    queueMicrotask(() => {
                        element.focus();
                        element.setSelectionRange(element.value.length, element.value.length);
                    });
                }}
                id={id}
                type="text"
                class="field-input settings-text-input"
                value={email()}
                autocomplete="off"
                spellcheck="false"
                onInput={(event) => {
                    set_email(event.currentTarget.value);
                }}
            />
        </SettingsDialog>
    );
}

// For the owner of a demo organization, who has no email yet.
export function AddEmailDialog(props: {
    on_close: () => void;
    on_sent: (email: string) => void;
}): JSX.Element {
    const {state, account} = use_app();
    const email_id = createUniqueId();
    const name_id = createUniqueId();
    const visibility_id = createUniqueId();
    const [email, set_email] = createSignal("");
    const [full_name, set_full_name] = createSignal(
        state.users[state.current_user_id]?.full_name ?? "",
    );
    const [visibility, set_visibility] = createSignal(
        String(read_user_setting(state.settings_data, "email_address_visibility", z.number()) ?? 1),
    );
    return (
        <SettingsDialog
            title={$t({defaultMessage: "Add email"})}
            submit_label={$t({defaultMessage: "Add"})}
            submit_disabled={email().trim() === "" || full_name().trim() === ""}
            on_submit={async () => {
                await update_user_settings(account, {
                    email: email().trim(),
                    full_name: full_name().trim(),
                    email_address_visibility: Number(visibility()),
                });
                props.on_sent(email().trim());
            }}
            on_close={props.on_close}
        >
            <SettingsField label={$t({defaultMessage: "Email"})} for_id={email_id}>
                <SettingsTextInput
                    id={email_id}
                    type="email"
                    value={email()}
                    on_input={set_email}
                />
            </SettingsField>
            <SettingsField
                label={$t({defaultMessage: "Who can access your email address"})}
                for_id={visibility_id}
                help_url="/help/configure-email-visibility"
            >
                <SettingsSelect
                    id={visibility_id}
                    value={visibility()}
                    options={email_address_visibility_options().map((option) => ({
                        value: String(option.value),
                        label: option.label,
                    }))}
                    on_change={set_visibility}
                />
            </SettingsField>
            <SettingsField label={$t({defaultMessage: "Name"})} for_id={name_id}>
                <p class="settings-dialog-text">
                    {$t({
                        defaultMessage:
                            "If you haven't updated your name, consider doing so before inviting others to join.",
                    })}
                </p>
                <SettingsTextInput
                    id={name_id}
                    value={full_name()}
                    maxlength={60}
                    on_input={set_full_name}
                />
            </SettingsField>
        </SettingsDialog>
    );
}

type RatePassword = (password: string) => PasswordQuality;

function PasswordStrengthBar(props: {quality: PasswordQuality}): JSX.Element {
    return (
        <div
            class="account-password-strength"
            role="meter"
            aria-label={$t({defaultMessage: "Password strength"})}
            aria-valuemin="0"
            aria-valuemax="100"
            aria-valuenow={props.quality.percent}
        >
            <div
                class={[
                    "account-password-strength-bar",
                    {"account-password-strength-bar-acceptable": props.quality.acceptable},
                ]}
                style={{width: `${String(props.quality.percent)}%`}}
            />
        </div>
    );
}

export function ChangePasswordDialog(props: {on_close: () => void}): JSX.Element {
    const {state, account} = use_app();
    const old_id = createUniqueId();
    const new_id = createUniqueId();
    const [old_password, set_old_password] = createSignal("");
    const [new_password, set_new_password] = createSignal("");
    const rules = createMemo((): PasswordRules => ({
        min_length: read_setting(state.settings_data, "password_min_length", z.number()) ?? 0,
        max_length: read_setting(state.settings_data, "password_max_length", z.number()) ?? 100,
        min_guesses: read_setting(state.settings_data, "password_min_guesses", z.number()) ?? 0,
    }));
    const [rate_password, set_rate_password] = createSignal<RatePassword | undefined>(undefined);
    const load_rate_password = async (): Promise<void> => {
        try {
            const {password_quality} = await import("../password_quality.ts");
            set_rate_password(() => (password: string) => password_quality(password, rules()));
        } catch {
            // Submitting the dialog reports this.
        }
    };
    const loading = load_rate_password();
    return (
        <SettingsDialog
            title={$t({defaultMessage: "Change password"})}
            submit_label={$t({defaultMessage: "Change"})}
            on_submit={async () => {
                if (old_password() === "") {
                    throw input_error($t({defaultMessage: "Please enter your password."}));
                }
                if (new_password() === "") {
                    throw input_error($t({defaultMessage: "Please choose a new password."}));
                }
                const {max_length} = rules();
                if (new_password().length > max_length) {
                    throw input_error(
                        $t(
                            {defaultMessage: "Maximum password length: {max_length} characters."},
                            {max_length},
                        ),
                    );
                }
                await loading;
                const rate = rate_password();
                if (rate === undefined) {
                    throw input_error(
                        $t({
                            defaultMessage:
                                "An internal error occurred; try reloading the page. Sorry for the trouble!",
                        }),
                    );
                }
                if (!rate(new_password()).acceptable) {
                    throw input_error($t({defaultMessage: "New password is too weak!"}));
                }
                await update_user_settings(account, {
                    old_password: old_password(),
                    new_password: new_password(),
                });
            }}
            on_close={() => {
                // Passwords do not linger in the page.
                set_old_password("");
                set_new_password("");
                props.on_close();
            }}
        >
            <div class="account-password-label">
                <label class="settings-dialog-label" for={old_id}>
                    {$t({defaultMessage: "Old password"})}
                </label>
                <a
                    class="account-forgot-password"
                    href="/accounts/password/reset/"
                    target="_blank"
                    rel="noopener noreferrer"
                >
                    {$t({defaultMessage: "Forgot it?"})}
                </a>
            </div>
            <div class="account-password-row">
                <SettingsPasswordInput
                    id={old_id}
                    value={old_password()}
                    on_input={set_old_password}
                    autocomplete="current-password"
                    autofocus={true}
                />
            </div>
            <label class="settings-dialog-label" for={new_id}>
                {$t({defaultMessage: "New password"})}
            </label>
            <div class="account-password-row">
                <SettingsPasswordInput
                    id={new_id}
                    value={new_password()}
                    on_input={set_new_password}
                    autocomplete="new-password"
                />
            </div>
            <Show when={rate_password()}>
                {(rate) => (
                    <PasswordStrengthBar
                        quality={
                            // Even the weakest password shows a bit of
                            // the bar, and none at all shows nothing.
                            new_password() === ""
                                ? {percent: 0, acceptable: false}
                                : rate()(new_password())
                        }
                    />
                )}
            </Show>
        </SettingsDialog>
    );
}

export function ApiKeyDialog(props: {on_close: () => void}): JSX.Element {
    const {state, account} = use_app();
    const password_id = createUniqueId();
    const password_auth = (): boolean =>
        read_setting(state.settings_data, "realm_password_auth_enabled", z.boolean()) ?? false;
    // Without password authentication, the user has no password to
    // confirm, and the web app shows the key at once.
    const [api_key, set_api_key] = createSignal<string | undefined>(undefined);
    onSettled(() => {
        if (!password_auth()) {
            void (async () => {
                try {
                    set_api_key(await fetch_api_key(account, ""));
                } catch {
                    // Submitting the dialog asks again, and shows the
                    // error.
                }
            })();
        }
    });
    const [password, set_password] = createSignal("");
    const zuliprc_url = (key: string): string =>
        text_file_url(
            zuliprc_content({
                email: delivery_email(state),
                api_key: key,
                site: state.realm.realm_url,
            }),
        );

    return (
        <SettingsDialog
            title={$t({defaultMessage: "Your API key"})}
            submit_label={
                api_key() === undefined
                    ? $t({defaultMessage: "Get API key"})
                    : $t({defaultMessage: "Generate new API key"})
            }
            keep_open_on_submit={true}
            cancel_label={$t({defaultMessage: "Close"})}
            footer_extra={
                <Show when={api_key()}>
                    {(key) => (
                        <ButtonLink
                            variant="secondary"
                            size="small"
                            class="account-download-zuliprc"
                            href={zuliprc_url(key())}
                            download="zuliprc"
                        >
                            {$t({defaultMessage: "Download zuliprc"})}
                        </ButtonLink>
                    )}
                </Show>
            }
            on_submit={async () => {
                const old_key = api_key();
                if (old_key === undefined) {
                    const key = await fetch_api_key(account, password());
                    set_password("");
                    set_api_key(key);
                    return;
                }
                set_api_key(await regenerate_api_key(delivery_email(state), old_key));
            }}
            on_close={() => {
                set_password("");
                props.on_close();
            }}
        >
            <Show
                when={api_key()}
                fallback={
                    <Show when={password_auth()}>
                        <p class="settings-dialog-text">
                            {$t({
                                defaultMessage:
                                    "Please re-enter your password to confirm your identity.",
                            })}
                        </p>
                        <label class="settings-dialog-label" for={password_id}>
                            {$t({defaultMessage: "Your password"})}
                        </label>
                        <div class="account-password-row">
                            <SettingsPasswordInput
                                id={password_id}
                                value={password()}
                                on_input={set_password}
                                autocomplete="current-password"
                                autofocus={true}
                            />
                        </div>
                        <p class="account-dialog-small">
                            {$t_jsx(
                                {
                                    defaultMessage:
                                        "If you don't know your password, you can <z-link>reset it</z-link>.",
                                },
                                {
                                    "z-link": (chunks) => (
                                        <a
                                            href="/accounts/password/reset/"
                                            target="_blank"
                                            rel="noopener noreferrer"
                                        >
                                            {chunks}
                                        </a>
                                    ),
                                },
                            )}
                        </p>
                    </Show>
                }
            >
                {(key) => (
                    <>
                        <div class="settings-copy-row">
                            <code class="settings-copy-value">{key()}</code>
                            <SettingsCopyButton
                                label={$t({defaultMessage: "Copy API key"})}
                                text={key}
                            />
                        </div>
                        <p class="account-dialog-small">
                            {$t({
                                defaultMessage:
                                    "Generating a new API key will immediately log you out of this account on all mobile devices.",
                            })}
                        </p>
                    </>
                )}
            </Show>
        </SettingsDialog>
    );
}

export function DeactivateDialog(props: {on_close: () => void}): JSX.Element {
    const {state, account, actions} = use_app();
    const [is_last_user, set_is_last_user] = createSignal(false);
    return (
        <SettingsDialog
            title={$t({defaultMessage: "Deactivate your account"})}
            submit_label={$t({defaultMessage: "Confirm"})}
            submit_variant="danger"
            keep_open_on_submit={true}
            on_submit={async () => {
                try {
                    await deactivate_own_user(account);
                } catch (error) {
                    if (error instanceof ApiError && error.code === "CANNOT_DEACTIVATE_LAST_USER") {
                        if (is_only_owner(state, state.current_user_id)) {
                            throw input_error(
                                $t({
                                    defaultMessage:
                                        "Error: Cannot deactivate the only organization owner.",
                                }),
                            );
                        }
                        set_is_last_user(true);
                        return;
                    }
                    throw error;
                }
                actions.log_out();
            }}
            error={
                is_last_user()
                    ? $t_jsx(
                          {
                              defaultMessage:
                                  "Error: Cannot deactivate the only user. You can deactivate the whole organization though in your <z-link>organization profile settings</z-link>.",
                          },
                          {
                              "z-link": (chunks) => (
                                  <a href="#organization/organization-profile">{chunks}</a>
                              ),
                          },
                      )
                    : undefined
            }
            on_close={props.on_close}
        >
            <p class="settings-dialog-text">
                {$t({
                    defaultMessage:
                        "By deactivating your account, you will be logged out immediately.",
                })}
            </p>
            <p class="settings-dialog-text">
                {$t({defaultMessage: "Note that any bots that you maintain will be disabled."})}
            </p>
            <p class="settings-dialog-text">
                {$t({defaultMessage: "Are you sure you want to deactivate your account?"})}
            </p>
        </SettingsDialog>
    );
}
