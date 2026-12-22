// Personal settings / Account & privacy: the user's email, password,
// role and account deactivation, the privacy settings, and the API
// key, as zulip/zulip's account_settings.hbs, privacy_settings.hbs
// and settings_account.ts (Apache-2.0). Each change is saved at once;
// the email, password, API key and deactivation go through dialogs.

import "./account_and_privacy.css";

import type {JSX} from "@solidjs/web";
import {Show, createEffect, createMemo, createSignal, createUniqueId, onSettled} from "solid-js";
import * as z from "zod/mini";

import {ApiError} from "../../api/client.ts";
import {ButtonLink} from "../../controls/button.tsx";
import {create_form_value} from "../../forms/form_value.ts";
import {$t} from "../../i18n.ts";
import {CopyIcon, EditIcon} from "../../icons.tsx";
import {text_file_url} from "../../links.ts";
import {use_server_page_url} from "../../routing/server_page_url.ts";
import {use_app} from "../../state/app_context.ts";
import {current_user_role, is_only_owner, is_organization_owner} from "../../state/permissions.ts";
import {$t_jsx, bold} from "../../t_jsx.tsx";
import {ROLE_OWNER, role_name, role_values} from "../../user_roles.ts";
import {
    deactivate_own_user,
    fetch_api_key,
    regenerate_api_key,
    update_user_role,
    update_user_settings,
} from "../api/account.ts";
import {SettingsDialog} from "../controls/settings_dialog.tsx";
import {SettingsPasswordInput} from "../controls/settings_password_input.tsx";
import type {PasswordQuality, PasswordRules} from "../password_quality.ts";
import {
    SaveStatusIndicator,
    SettingsButton,
    SettingsCheckbox,
    SettingsField,
    SettingsSelect,
    SettingsSubsection,
    SettingsTextInput,
    create_save_status,
} from "../settings_controls.tsx";
import {read_setting, read_user_setting} from "../settings_data.ts";
import {email_address_visibility_options} from "../user_settings_fields.ts";

import {
    can_change_email,
    can_change_own_role,
    can_change_password,
    delivery_email,
    email_not_configured,
} from "./account_data.ts";
import {zuliprc_content} from "./bots_data.ts";
import {DeactivateOrganizationButton} from "./deactivate_organization.tsx";

// An error to show in a dialog, for a check made before the request.
function input_error(message: string): ApiError {
    return new ApiError({msg: message, code: "BAD_REQUEST", http_status: 0});
}

function ChangeEmailDialog(props: {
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
                class="settings-text-input"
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
function AddEmailDialog(props: {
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

function ChangePasswordDialog(props: {on_close: () => void}): JSX.Element {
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
            <label class="settings-dialog-label" for={old_id}>
                {$t({defaultMessage: "Old password"})}
            </label>
            <div class="account-password-row">
                <SettingsPasswordInput
                    id={old_id}
                    value={old_password()}
                    on_input={set_old_password}
                    autocomplete="current-password"
                    autofocus={true}
                />
                <a
                    class="account-forgot-password"
                    href="/accounts/password/reset/"
                    target="_blank"
                    rel="noopener noreferrer"
                >
                    {$t({defaultMessage: "Forgot it?"})}
                </a>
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
                {(rate) => <PasswordStrengthBar quality={rate()(new_password())} />}
            </Show>
        </SettingsDialog>
    );
}

// A translated message with one <z-link> tag, split into the text
// before the link, the link's text and the text after it.
function split_link_message(message: (link: (parts: string[]) => string) => string): string[] {
    const marker = "\0";
    const parts = message((chunks) => `${marker}${chunks.join("")}${marker}`).split(marker);
    return [parts[0] ?? "", parts[1] ?? "", parts[2] ?? ""];
}

function ApiKeyDialog(props: {on_close: () => void}): JSX.Element {
    const {state, account} = use_app();
    const reset_message = split_link_message((link) =>
        $t(
            {defaultMessage: "If you don't know your password, you can <z-link>reset it</z-link>."},
            {"z-link": link},
        ),
    );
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
    const [copied, set_copied] = createSignal(false);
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
                set_copied(false);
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
                            {reset_message[0]}
                            <a
                                href="/accounts/password/reset/"
                                target="_blank"
                                rel="noopener noreferrer"
                            >
                                {reset_message[1]}
                            </a>
                            {reset_message[2]}
                        </p>
                    </Show>
                }
            >
                {(key) => (
                    <>
                        <div class="account-api-key">
                            <code class="account-api-key-value">{key()}</code>
                            <button
                                type="button"
                                class="settings-icon-button account-api-key-copy"
                                aria-label={$t({defaultMessage: "Copy API key"})}
                                data-tooltip={
                                    copied()
                                        ? $t({defaultMessage: "Copied!"})
                                        : $t({defaultMessage: "Copy API key"})
                                }
                                onClick={() => {
                                    void (async () => {
                                        await navigator.clipboard.writeText(key());
                                        set_copied(true);
                                    })();
                                }}
                            >
                                <CopyIcon class="account-api-key-copy-icon" />
                            </button>
                            <Show when={copied()}>
                                <span class="account-api-key-copied" role="status">
                                    {$t({defaultMessage: "Copied!"})}
                                </span>
                            </Show>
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

function DeactivateDialog(props: {on_close: () => void}): JSX.Element {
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

type OpenDialog = "email" | "add_email" | "password" | "api_key" | "deactivate";

export function AccountAndPrivacySection(): JSX.Element {
    const {state, account} = use_app();
    const server_page_url = use_server_page_url();
    const account_status = create_save_status();
    const privacy_status = create_save_status();
    const [dialog, set_dialog] = createSignal<OpenDialog | undefined>(undefined);
    const [email_sent_to, set_email_sent_to] = createSignal<string | undefined>(undefined);
    // Until the user confirms the new address.
    createEffect(
        () => delivery_email(state),
        () => {
            set_email_sent_to(undefined);
        },
        {defer: true},
    );
    const email_id = createUniqueId();
    const role_id = createUniqueId();
    const visibility_id = createUniqueId();

    // Who cannot deactivate their account may deactivate the
    // organization instead.
    const is_only_human = createMemo(
        () =>
            Object.values(state.users).filter((user) => user.is_active && !user.is_bot).length ===
            1,
    );

    const data = (): Record<string, unknown> => state.settings_data;
    const user_setting = (name: string): boolean =>
        read_user_setting(data(), name, z.boolean()) ?? false;
    const save_privacy = (params: Record<string, boolean | number>): void => {
        void privacy_status.run(async () => {
            await update_user_settings(account, params);
        });
    };
    const read_receipts_enabled = (): boolean =>
        read_setting(data(), "realm_enable_read_receipts", z.boolean()) ?? true;
    const export_without_consent = (): boolean =>
        read_setting(data(), "realm_owner_full_content_access", z.boolean()) ?? false;
    const has_data_export_setting = (): boolean =>
        read_user_setting(data(), "allow_private_data_export", z.boolean()) !== undefined;
    const role = (): number => current_user_role(state);
    const close = (): void => {
        set_dialog(undefined);
    };
    const on_email_sent = (email: string): void => {
        set_email_sent_to(email);
    };

    return (
        <div class="account-settings">
            <SettingsSubsection
                title={$t({defaultMessage: "Account"})}
                status={<SaveStatusIndicator status={account_status.status()} />}
            >
                <Show
                    when={!email_not_configured(state)}
                    fallback={
                        <div class="settings-field">
                            <p class="account-add-email-text">
                                {$t({
                                    defaultMessage:
                                        "Add your email to invite other users or convert to a permanent Zulip organization.",
                                })}
                            </p>
                            <SettingsButton
                                variant="quiet"
                                on_click={() => {
                                    set_dialog("add_email");
                                }}
                            >
                                {$t({defaultMessage: "Add email"})}
                            </SettingsButton>
                        </div>
                    }
                >
                    <SettingsField label={$t({defaultMessage: "Email"})} for_id={email_id}>
                        <div
                            class={[
                                "account-email",
                                {"account-email-editable": can_change_email(state)},
                            ]}
                            data-tooltip={
                                can_change_email(state)
                                    ? undefined
                                    : $t({
                                          defaultMessage:
                                              "Email address changes are disabled in this organization.",
                                      })
                            }
                        >
                            <input
                                id={email_id}
                                type="email"
                                class="settings-text-input account-email-input"
                                value={delivery_email(state)}
                                disabled={true}
                            />
                            <Show when={can_change_email(state)}>
                                <button
                                    type="button"
                                    class="account-email-edit"
                                    aria-label={$t({defaultMessage: "Change your email"})}
                                    data-tooltip={$t({defaultMessage: "Change your email"})}
                                    onClick={() => {
                                        set_dialog("email");
                                    }}
                                >
                                    <EditIcon class="account-email-edit-icon" />
                                </button>
                            </Show>
                        </div>
                        <Show when={email_sent_to()}>
                            {(email) => (
                                <p class="account-email-status" role="status">
                                    {$t_jsx(
                                        {
                                            defaultMessage:
                                                "Check your email (<b>{email}</b>) to confirm the new address.",
                                        },
                                        {email: email(), b: bold},
                                    )}
                                </p>
                            )}
                        </Show>
                    </SettingsField>
                </Show>
                <Show when={state.page_params.two_fa_enabled}>
                    <SettingsField label={$t({defaultMessage: "Two factor authentication"})}>
                        <div class="account-two-factor">
                            {state.page_params.two_fa_enabled_user
                                ? $t({defaultMessage: "Enabled"})
                                : $t({defaultMessage: "Disabled"})}
                            <ButtonLink
                                variant="secondary"
                                size="small"
                                href={server_page_url("/account/two_factor/")}
                                target="_blank"
                                rel="noopener noreferrer"
                            >
                                {$t({defaultMessage: "Setup"})}
                            </ButtonLink>
                        </div>
                    </SettingsField>
                </Show>
                <Show when={can_change_password(state)}>
                    <SettingsField label={$t({defaultMessage: "Password"})}>
                        <div>
                            <SettingsButton
                                variant="neutral"
                                on_click={() => {
                                    set_dialog("password");
                                }}
                            >
                                {$t({defaultMessage: "Change your password"})}
                            </SettingsButton>
                        </div>
                    </SettingsField>
                </Show>
                <SettingsField
                    label={$t({defaultMessage: "Role"})}
                    for_id={role_id}
                    help_url="/help/user-roles"
                >
                    <span
                        class="account-role-container"
                        data-tooltip={
                            is_only_owner(state, state.current_user_id)
                                ? $t({
                                      defaultMessage:
                                          "Because you are the only organization owner, you cannot change your role.",
                                  })
                                : undefined
                        }
                    >
                        <SettingsSelect
                            id={role_id}
                            value={String(role())}
                            options={role_values
                                .filter(
                                    (value) => value !== ROLE_OWNER || is_organization_owner(state),
                                )
                                .map((value) => ({
                                    value: String(value),
                                    label: role_name(value),
                                }))}
                            disabled={!can_change_own_role(state)}
                            on_change={(value) => {
                                void account_status.run(async () => {
                                    await update_user_role(
                                        account,
                                        state.current_user_id,
                                        Number(value),
                                    );
                                });
                            }}
                        />
                    </span>
                </SettingsField>
            </SettingsSubsection>

            <SettingsSubsection
                title={$t({defaultMessage: "Privacy"})}
                status={<SaveStatusIndicator status={privacy_status.status()} />}
            >
                <SettingsCheckbox
                    label={$t({
                        defaultMessage: "Let recipients see when I'm typing direct messages",
                    })}
                    checked={user_setting("send_private_typing_notifications")}
                    on_change={(checked) => {
                        save_privacy({send_private_typing_notifications: checked});
                    }}
                />
                <SettingsCheckbox
                    label={$t({
                        defaultMessage: "Let recipients see when I'm typing messages in channels",
                    })}
                    checked={user_setting("send_stream_typing_notifications")}
                    on_change={(checked) => {
                        save_privacy({send_stream_typing_notifications: checked});
                    }}
                />
                <SettingsCheckbox
                    label={$t({defaultMessage: "Let others see when I've read messages"})}
                    checked={user_setting("send_read_receipts")}
                    help_url="/help/read-receipts"
                    {...(!read_receipts_enabled() && {
                        description: $t({
                            defaultMessage:
                                "Read receipts are currently disabled in this organization.",
                        }),
                    })}
                    on_change={(checked) => {
                        save_privacy({send_read_receipts: checked});
                    }}
                />
                <SettingsCheckbox
                    label={
                        <>
                            {$t({defaultMessage: "Display my availability to other users"})} (
                            <i>{$t({defaultMessage: "invisible mode off"})}</i>)
                        </>
                    }
                    checked={user_setting("presence_enabled")}
                    help_url="/help/status-and-availability"
                    on_change={(checked) => {
                        save_privacy({presence_enabled: checked});
                    }}
                />
                <Show when={has_data_export_setting()}>
                    <SettingsCheckbox
                        label={$t({defaultMessage: "Let administrators export my private data"})}
                        checked={
                            user_setting("allow_private_data_export") || export_without_consent()
                        }
                        disabled={export_without_consent()}
                        help_url="/help/export-your-organization#export-your-organization"
                        {...(export_without_consent() && {
                            description: $t({
                                defaultMessage:
                                    "Administrators of this organization are allowed to export private data for all users.",
                            }),
                        })}
                        on_change={(checked) => {
                            save_privacy({allow_private_data_export: checked});
                        }}
                    />
                </Show>
                <SettingsField
                    class="account-email-visibility"
                    label={$t({defaultMessage: "Who can access your email address"})}
                    for_id={visibility_id}
                    help_url="/help/configure-email-visibility"
                >
                    <span
                        class="account-email-visibility-container"
                        data-tooltip={
                            email_not_configured(state)
                                ? $t({
                                      defaultMessage:
                                          "Configure your email to access this feature.",
                                  })
                                : undefined
                        }
                    >
                        <SettingsSelect
                            id={visibility_id}
                            value={String(
                                read_user_setting(data(), "email_address_visibility", z.number()) ??
                                    "",
                            )}
                            options={email_address_visibility_options().map((option) => ({
                                value: String(option.value),
                                label: option.label,
                            }))}
                            disabled={email_not_configured(state)}
                            on_change={(value) => {
                                save_privacy({email_address_visibility: Number(value)});
                            }}
                        />
                    </span>
                </SettingsField>
            </SettingsSubsection>

            <SettingsSubsection title={$t({defaultMessage: "API key"})}>
                <p class="account-api-key-note">
                    {$t({
                        defaultMessage:
                            "An API key can be used to programmatically access a Zulip account. Anyone with access to your API key has the ability to read your messages, send messages on your behalf, and otherwise impersonate you on Zulip, so you should guard your API key as carefully as you guard your password.",
                    })}
                    <br />
                    {$t({
                        defaultMessage:
                            "We recommend creating bots and using the bots' accounts and API keys to access the Zulip API, unless the task requires access to your account.",
                    })}
                </p>
                <span
                    class="account-api-key-button-container"
                    data-tooltip={
                        email_not_configured(state)
                            ? $t({defaultMessage: "Add an email to access your API key."})
                            : undefined
                    }
                >
                    <SettingsButton
                        variant="neutral"
                        disabled={email_not_configured(state)}
                        on_click={() => {
                            set_dialog("api_key");
                        }}
                    >
                        {$t({defaultMessage: "Manage your API key"})}
                    </SettingsButton>
                </span>
            </SettingsSubsection>

            <SettingsSubsection title={$t({defaultMessage: "Danger zone"})}>
                <div class="account-danger-buttons">
                    <span
                        class="account-deactivate-container"
                        data-tooltip={
                            is_only_owner(state, state.current_user_id)
                                ? $t({
                                      defaultMessage:
                                          "Because you are the only organization owner, you cannot deactivate your account.",
                                  })
                                : undefined
                        }
                    >
                        <SettingsButton
                            variant="danger"
                            disabled={is_only_owner(state, state.current_user_id)}
                            on_click={() => {
                                set_dialog("deactivate");
                            }}
                        >
                            {$t({defaultMessage: "Deactivate account"})}
                        </SettingsButton>
                    </span>
                    <Show when={is_only_human()}>
                        <DeactivateOrganizationButton />
                    </Show>
                </div>
            </SettingsSubsection>

            <Show when={dialog() === "email"}>
                <ChangeEmailDialog on_close={close} on_sent={on_email_sent} />
            </Show>
            <Show when={dialog() === "add_email"}>
                <AddEmailDialog on_close={close} on_sent={on_email_sent} />
            </Show>
            <Show when={dialog() === "password"}>
                <ChangePasswordDialog on_close={close} />
            </Show>
            <Show when={dialog() === "api_key"}>
                <ApiKeyDialog on_close={close} />
            </Show>
            <Show when={dialog() === "deactivate"}>
                <DeactivateDialog on_close={close} />
            </Show>
        </div>
    );
}
