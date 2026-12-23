// The privacy settings, as zulip/zulip's privacy_settings.hbs
// (Apache-2.0). Each change is saved at once.

import type {JSX} from "@solidjs/web";
import {Show, createUniqueId} from "solid-js";
import * as z from "zod/mini";

import {$t} from "../../i18n.ts";
import {use_app} from "../../state/app_context.ts";
import {update_user_settings} from "../api/account.ts";
import {SaveStatusIndicator, create_save_status} from "../save_status.tsx";
import {
    SettingsCheckbox,
    SettingsField,
    SettingsSelect,
    SettingsSubsection,
} from "../settings_controls.tsx";
import {read_setting, read_user_setting} from "../settings_data.ts";
import {email_address_visibility_options} from "../user_settings_fields.ts";

import {email_not_configured} from "./account_data.ts";

export function PrivacySubsection(): JSX.Element {
    const {state, account} = use_app();
    const privacy_status = create_save_status();
    const visibility_id = createUniqueId();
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

    return (
        <SettingsSubsection
            title={$t({defaultMessage: "Privacy"})}
            status={<SaveStatusIndicator status={privacy_status.status()} />}
        >
            <SettingsCheckbox
                saves_at_once
                label={$t({
                    defaultMessage: "Let recipients see when I'm typing direct messages",
                })}
                checked={user_setting("send_private_typing_notifications")}
                on_change={(checked) => {
                    save_privacy({send_private_typing_notifications: checked});
                }}
            />
            <SettingsCheckbox
                saves_at_once
                label={$t({
                    defaultMessage: "Let recipients see when I'm typing messages in channels",
                })}
                checked={user_setting("send_stream_typing_notifications")}
                on_change={(checked) => {
                    save_privacy({send_stream_typing_notifications: checked});
                }}
            />
            <SettingsCheckbox
                saves_at_once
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
                saves_at_once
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
                    saves_at_once
                    label={$t({defaultMessage: "Let administrators export my private data"})}
                    checked={user_setting("allow_private_data_export") || export_without_consent()}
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
                                  defaultMessage: "Configure your email to access this feature.",
                              })
                            : undefined
                    }
                >
                    <SettingsSelect
                        id={visibility_id}
                        value={String(
                            read_user_setting(data(), "email_address_visibility", z.number()) ?? "",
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
    );
}
