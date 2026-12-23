// Organization settings / Organization settings, as zulip/zulip's
// organization_settings_admin.hbs and settings_org.ts (Apache-2.0):
// billing, automated messages, onboarding, notification security,
// compose and message feed settings, and message retention. Owners
// may change everything; administrators all but billing and message
// retention; others see the settings read-only.

import "./organization_settings.css";
import "../../controls/text_link.css";
import type {JSX} from "@solidjs/web";
import {Show} from "solid-js";
import * as z from "zod/mini";

import {$t} from "../../i18n.ts";
import {use_app} from "../../state/app_context.ts";
import {get_final_topic_display_name} from "../../topics.ts";
import {create_picker_texts} from "../controls/picker_texts.ts";
import {create_pending_changes} from "../pending_changes.tsx";
import {PLAN_TYPE_SELF_HOSTED} from "../realm_plan.ts";
import {
    media_preview_size_options,
    message_retention_days,
    message_retention_input,
    message_retention_param,
    named_id_options,
    named_options_schema,
    topics_policy_options,
} from "../realm_settings_data.ts";
import {SettingsCheckbox, SettingsField, SettingsSelect} from "../settings_controls.tsx";
import {UpgradeBanner} from "../upgrade_banner.tsx";

import {AutomatedMessages} from "./announcement_settings.tsx";
import {CodeLanguageField} from "./code_language_field.tsx";
import {OnboardingSettings} from "./onboarding_settings.tsx";
import {
    AdminOnlyBanner,
    GroupSettingField,
    Italicized,
    NumberSelect,
    RealmSubsection,
    TimeLimitField,
    create_group_field,
    create_input_field,
    create_realm_field,
    group_setting_param,
    italic_tag,
    request_from_changes,
    time_limit_input_schema,
    use_help_url,
    use_realm_permissions,
    use_realm_setting,
} from "./realm_section_shared.tsx";

export function OrganizationSettings(): JSX.Element {
    return (
        <div class="realm-settings-section">
            <AdminOnlyBanner />
            <BillingSettings />
            <AutomatedMessages />
            <OnboardingSettings />
            <NotificationsSecurity />
            <ComposeSettings />
            <MessageFeedSettings />
            <MessageRetention />
        </div>
    );
}

function BillingSettings(): JSX.Element {
    const permissions = use_realm_permissions();
    const help_url = use_help_url();
    const pending = create_pending_changes("billing");
    const texts = create_picker_texts();
    const can_edit = (): boolean => permissions.is_owner();
    const billing_group = create_group_field(pending, "can_manage_billing_group");
    const plan_type = use_realm_setting("realm_plan_type", z.number(), 0);
    const label = (): string => $t({defaultMessage: "Who can manage plans and billing"});
    return (
        <RealmSubsection
            title={$t({defaultMessage: "Billing"})}
            can_edit={can_edit()}
            pending={pending}
            invalid={texts.any}
            build_request={() =>
                request_from_changes(pending, {
                    can_manage_billing_group: () => ({
                        can_manage_billing_group: group_setting_param(billing_group),
                    }),
                })
            }
        >
            <GroupSettingField
                name="can_manage_billing_group"
                label={label()}
                label_text={label()}
                field={billing_group}
                can_edit={can_edit()}
                help_url={
                    plan_type() === PLAN_TYPE_SELF_HOSTED
                        ? "https://zulip.com/help/self-hosted-billing"
                        : help_url("zulip-cloud-billing")
                }
                on_text_change={texts.on_text_change("can_manage_billing_group")}
            />
        </RealmSubsection>
    );
}

function NotificationsSecurity(): JSX.Element {
    const permissions = use_realm_permissions();
    const help_url = use_help_url();
    const pending = create_pending_changes("notifications_security");
    const can_edit = (): boolean => permissions.is_admin();
    const e2ee = create_realm_field(pending, "require_e2ee_push_notifications", z.boolean(), false);
    const email_content = create_realm_field(
        pending,
        "message_content_allowed_in_email_notifications",
        z.boolean(),
        true,
    );
    return (
        <RealmSubsection
            title={$t({defaultMessage: "Notifications security"})}
            can_edit={can_edit()}
            pending={pending}
            build_request={() => request_from_changes(pending)}
        >
            <SettingsCheckbox
                label={$t({defaultMessage: "Require end-to-end encryption for push notifications"})}
                help_url={help_url("mobile-notifications")}
                checked={e2ee.value()}
                disabled={!can_edit()}
                on_change={e2ee.set}
            />
            <SettingsCheckbox
                label={$t({defaultMessage: "Allow message content in message notification emails"})}
                checked={email_content.value()}
                disabled={!can_edit()}
                on_change={email_content.set}
            />
        </RealmSubsection>
    );
}

function ComposeSettings(): JSX.Element {
    const {state} = use_app();
    const permissions = use_realm_permissions();
    const help_url = use_help_url();
    const pending = create_pending_changes("compose");
    const can_edit = (): boolean => permissions.is_admin();
    const gif_policy = create_realm_field(pending, "gif_rating_policy", z.number(), 0);
    const gif_options = use_realm_setting("gif_rating_policy_options", named_options_schema, {});
    const api_key = (name: string): (() => string) => use_realm_setting(name, z.string(), "");
    const gif_keys = [api_key("giphy_api_key"), api_key("tenor_api_key"), api_key("klipy_api_key")];
    const gif_keys_empty = (): boolean => gif_keys.every((key) => key() === "");
    const topics_policy = create_realm_field(
        pending,
        "topics_policy",
        z.string(),
        "allow_empty_topic",
    );
    const empty_topic_name = (): string => get_final_topic_display_name("", state.realm);
    const topics_policy_label = (): string =>
        $t(
            {defaultMessage: "Default <i>{empty_topic_name}</i> topic configuration for channels"},
            {empty_topic_name: empty_topic_name(), i: italic_tag},
        );

    return (
        <RealmSubsection
            title={$t({defaultMessage: "Compose settings"})}
            can_edit={can_edit()}
            pending={pending}
            build_request={() => request_from_changes(pending)}
        >
            <NumberSelect
                id="id_realm_gif_rating_policy"
                label={$t({defaultMessage: "GIF picker"})}
                help_url={
                    gif_keys_empty()
                        ? "https://zulip.readthedocs.io/en/latest/production/gif-picker-integrations.html"
                        : help_url("animated-gifs")
                }
                field={gif_policy}
                options={named_id_options(gif_options())}
                disabled={!can_edit() || gif_keys_empty()}
            />
            <SettingsField
                label={<Italicized text={topics_policy_label()} />}
                for_id="id_realm_topics_policy"
            >
                <SettingsSelect
                    id="id_realm_topics_policy"
                    value={topics_policy.value()}
                    options={topics_policy_options(empty_topic_name())}
                    disabled={!can_edit()}
                    on_change={topics_policy.set}
                />
            </SettingsField>
        </RealmSubsection>
    );
}

function MessageFeedSettings(): JSX.Element {
    const permissions = use_realm_permissions();
    const pending = create_pending_changes("message_feed");
    const help_url = use_help_url();
    const can_edit = (): boolean => permissions.is_admin();
    const code_language = create_realm_field(
        pending,
        "default_code_block_language",
        z.string(),
        "",
    );
    const read_receipts = create_realm_field(pending, "enable_read_receipts", z.boolean(), true);
    const media_size = create_realm_field(pending, "media_preview_size", z.number(), 100);
    const image_preview = create_realm_field(pending, "inline_image_preview", z.boolean(), true);
    const url_preview = create_realm_field(pending, "inline_url_embed_preview", z.boolean(), false);
    const server_image_preview = use_realm_setting(
        "server_inline_image_preview",
        z.boolean(),
        false,
    );
    const server_url_preview = use_realm_setting(
        "server_inline_url_embed_preview",
        z.boolean(),
        false,
    );
    return (
        <RealmSubsection
            title={$t({defaultMessage: "Message feed settings"})}
            can_edit={can_edit()}
            pending={pending}
            build_request={() => request_from_changes(pending)}
        >
            <CodeLanguageField
                id="id_realm_default_code_block_language"
                value={code_language.value()}
                disabled={!can_edit()}
                on_change={code_language.set}
            />
            <SettingsCheckbox
                label={
                    <>
                        {$t({defaultMessage: "Enable read receipts"})}{" "}
                        <span class="realm-label-parens">
                            (
                            {$t({
                                defaultMessage:
                                    "Users can always disable their personal read receipts.",
                            })}
                            )
                        </span>
                    </>
                }
                checked={read_receipts.value()}
                disabled={!can_edit()}
                on_change={read_receipts.set}
            />
            <NumberSelect
                id="id_realm_media_preview_size"
                label={$t({defaultMessage: "Size of images and videos in messages"})}
                field={media_size}
                options={media_preview_size_options()}
                disabled={!can_edit()}
            />
            <Show when={server_image_preview()}>
                <SettingsCheckbox
                    label={$t({defaultMessage: "Show previews of linked images and videos"})}
                    help_url={help_url("image-video-and-website-previews")}
                    checked={image_preview.value()}
                    disabled={!can_edit()}
                    on_change={image_preview.set}
                />
            </Show>
            <Show when={server_url_preview()}>
                <SettingsCheckbox
                    label={$t({defaultMessage: "Show previews of linked websites"})}
                    help_url={help_url("image-video-and-website-previews")}
                    checked={url_preview.value()}
                    disabled={!can_edit()}
                    on_change={url_preview.set}
                />
            </Show>
        </RealmSubsection>
    );
}

function MessageRetention(): JSX.Element {
    const permissions = use_realm_permissions();
    const help_url = use_help_url();
    const pending = create_pending_changes("message_retention");
    const plan_is_not_limited = use_realm_setting("zulip_plan_is_not_limited", z.boolean(), true);
    const can_edit = (): boolean => permissions.is_owner() && plan_is_not_limited();
    const server_days = use_realm_setting("realm_message_retention_days", z.number(), -1);
    const retention = create_input_field(
        pending,
        "message_retention_days",
        server_days,
        message_retention_input,
        time_limit_input_schema,
    );
    return (
        <RealmSubsection
            title={$t({defaultMessage: "Message retention period"})}
            help_url={help_url("message-retention-policy")}
            can_edit={can_edit()}
            pending={pending}
            invalid={() =>
                message_retention_days(retention.input()) === undefined
                    ? $t({defaultMessage: "Cannot save invalid message retention period."})
                    : false
            }
            build_request={() =>
                request_from_changes(pending, {
                    message_retention_days() {
                        const days = message_retention_days(retention.input());
                        return days === undefined || days === server_days()
                            ? {}
                            : {message_retention_days: message_retention_param(days)};
                    },
                })
            }
        >
            <UpgradeBanner />
            <TimeLimitField
                label={<>{$t({defaultMessage: "Message retention period"})}</>}
                options={[
                    {value: "unlimited", label: $t({defaultMessage: "Retain forever"})},
                    {value: "custom_period", label: $t({defaultMessage: "Custom"})},
                ]}
                input={retention.input()}
                on_change={retention.set}
                custom_choice="custom_period"
                custom_label={$t({defaultMessage: "Retention period (days):"})}
                disabled={!can_edit()}
            />
        </RealmSubsection>
    );
}
