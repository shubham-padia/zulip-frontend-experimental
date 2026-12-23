// Personal settings / Account & privacy: the user's email, password,
// role and account deactivation, the privacy settings, and the API
// key, as zulip/zulip's account_settings.hbs, privacy_settings.hbs
// and settings_account.ts (Apache-2.0). Each change is saved at once;
// the email, password, API key and deactivation go through dialogs.

import "./account_and_privacy.css";

import type {JSX} from "@solidjs/web";
import {Show, createMemo, createSignal, createUniqueId} from "solid-js";
import * as z from "zod/mini";

import {ButtonLink} from "../../controls/button.tsx";
import {$t} from "../../i18n.ts";
import {EditIcon} from "../../icons.tsx";
import {use_server_page_url} from "../../routing/server_page_url.ts";
import {use_app} from "../../state/app_context.ts";
import {current_user_role, is_only_owner, is_organization_owner} from "../../state/permissions.ts";
import {$t_jsx, bold} from "../../t_jsx.tsx";
import {ROLE_OWNER, role_name, role_values} from "../../user_roles.ts";
import {update_user_role, update_user_settings} from "../api/account.ts";
import {
    SaveStatusIndicator,
    SettingsButton,
    SettingsCheckbox,
    SettingsField,
    SettingsSelect,
    SettingsSubsection,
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
import {
    AddEmailDialog,
    ApiKeyDialog,
    ChangeEmailDialog,
    ChangePasswordDialog,
    DeactivateDialog,
} from "./account_dialogs.tsx";
import {DeactivateOrganizationButton} from "./deactivate_organization.tsx";

type OpenDialog = "email" | "add_email" | "password" | "api_key" | "deactivate";

export function AccountAndPrivacySection(): JSX.Element {
    const {state, account} = use_app();
    const server_page_url = use_server_page_url();
    const account_status = create_save_status();
    const privacy_status = create_save_status();
    const [dialog, set_dialog] = createSignal<OpenDialog | undefined>(undefined);
    // Until the user confirms the new address.
    const [email_sent_to, set_email_sent_to] = createSignal<string | undefined>(() => {
        delivery_email(state);
        return undefined;
    });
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
