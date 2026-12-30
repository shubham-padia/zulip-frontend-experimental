// Personal settings / Account & privacy: the user's email, password,
// role and account deactivation, the privacy settings, and the API
// key, as zulip/zulip's account_settings.hbs, privacy_settings.hbs
// and settings_account.ts (Apache-2.0). Each change is saved at once;
// the email, password, API key and deactivation go through dialogs.

import "./account_and_privacy.css";

import type {JSX} from "@solidjs/web";
import {Show, createMemo, createSignal, createUniqueId} from "solid-js";

import {ButtonLink} from "../../controls/button.tsx";
import {IconButton} from "../../controls/icon_button.tsx";
import {$t} from "../../i18n.ts";
import {EditLineIcon} from "../../icons.tsx";
import {use_server_page_url} from "../../routing/server_page_url.ts";
import {use_app} from "../../state/app_context.ts";
import {current_user_role, is_only_owner, is_organization_owner} from "../../state/permissions.ts";
import {plain_users} from "../../state/plain_state.ts";
import {$t_jsx, bold} from "../../t_jsx.tsx";
import {ROLE_OWNER, role_name, role_values} from "../../user_roles.ts";
import {update_user_role} from "../api/account.ts";
import {SaveStatusIndicator, create_save_status} from "../save_status.tsx";
import {
    SettingsButton,
    SettingsField,
    SettingsSelect,
    SettingsSubsection,
} from "../settings_controls.tsx";

import {
    can_change_email,
    can_change_own_role,
    can_change_password,
    delivery_email,
    email_not_configured,
} from "./account_data.ts";
import {
    AddEmailDialog,
    ApiKeyDialog,
    ChangeEmailDialog,
    ChangePasswordDialog,
    DeactivateDialog,
} from "./account_dialogs.tsx";
import {DeactivateOrganizationButton} from "./deactivate_organization.tsx";
import {PrivacySubsection} from "./privacy_settings.tsx";

type OpenDialog = "email" | "add_email" | "password" | "api_key" | "deactivate";

// The email, password and role.
function AccountSubsection(props: {
    // The new address that the user has yet to confirm.
    email_sent_to: string | undefined;
    open_dialog: (dialog: OpenDialog) => void;
}): JSX.Element {
    const {state, account} = use_app();
    const server_page_url = use_server_page_url();
    const account_status = create_save_status();
    const email_id = createUniqueId();
    const role_id = createUniqueId();
    const role = (): number => current_user_role(state);
    return (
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
                                props.open_dialog("add_email");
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
                            class="field-input settings-text-input account-email-input"
                            value={delivery_email(state)}
                            disabled={true}
                        />
                        <Show when={can_change_email(state)}>
                            <IconButton
                                class="account-email-edit"
                                label={$t({defaultMessage: "Change your email"})}
                                icon={EditLineIcon}
                                onClick={() => {
                                    props.open_dialog("email");
                                }}
                            />
                        </Show>
                    </div>
                    <Show when={props.email_sent_to}>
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
                                props.open_dialog("password");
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
                            .filter((value) => value !== ROLE_OWNER || is_organization_owner(state))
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
    );
}

export function AccountAndPrivacySection(): JSX.Element {
    const {state} = use_app();
    const [dialog, set_dialog] = createSignal<OpenDialog | undefined>(undefined);
    // Until the user confirms the new address.
    const [email_sent_to, set_email_sent_to] = createSignal<string | undefined>(() => {
        delivery_email(state);
        return undefined;
    });

    // Who cannot deactivate their account may deactivate the
    // organization instead.
    const is_only_human = createMemo(
        () =>
            Object.values(plain_users(state)).filter((user) => user.is_active && !user.is_bot)
                .length === 1,
    );

    const close = (): void => {
        set_dialog(undefined);
    };
    const on_email_sent = (email: string): void => {
        set_email_sent_to(email);
    };

    return (
        <div>
            <AccountSubsection email_sent_to={email_sent_to()} open_dialog={set_dialog} />

            <PrivacySubsection />

            <SettingsSubsection title={$t({defaultMessage: "API key"})}>
                <div class="account-api-key-note">
                    <p>
                        {$t({
                            defaultMessage:
                                "An API key can be used to programmatically access a Zulip account. Anyone with access to your API key has the ability to read your messages, send messages on your behalf, and otherwise impersonate you on Zulip, so you should guard your API key as carefully as you guard your password.",
                        })}
                    </p>
                    <p>
                        {$t({
                            defaultMessage:
                                "We recommend creating bots and using the bots' accounts and API keys to access the Zulip API, unless the task requires access to your account.",
                        })}
                    </p>
                </div>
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
