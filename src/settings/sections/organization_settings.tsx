// Organization settings / Organization settings, as zulip/zulip's
// organization_settings_admin.hbs and settings_org.ts (Apache-2.0):
// billing, automated messages, onboarding, notification security,
// compose and message feed settings, and message retention. Owners
// may change everything; administrators all but billing and message
// retention; others see the settings read-only.

import "./organization_settings.css";

import type {JSX} from "@solidjs/web";
import {Show, createMemo, createSignal} from "solid-js";
import * as z from "zod/mini";

import {$t} from "../../i18n.ts";
import {narrow_near_hash} from "../../narrow_url.ts";
import {use_app} from "../../state/app_context.ts";
import {make_narrow_url_context} from "../../state/narrow_url_context.ts";
import pygments_data from "../../typeahead/pygments_data.json";
import {send_test_welcome_bot_message} from "../api/realm.ts";
import {SettingsDropdown} from "../controls/settings_dropdown.tsx";
import type {JitsiServerInput} from "../realm_settings_data.ts";
import {
    announcement_channel_options,
    code_block_language_options,
    digest_weekday_options,
    jitsi_server_input,
    jitsi_server_param,
    language_options,
    media_preview_size_options,
    message_retention_days,
    message_retention_input,
    message_retention_param,
    named_id_options,
    named_options_schema,
    topics_policy_options,
} from "../realm_settings_data.ts";
import type {PendingChanges} from "../settings_controls.tsx";
import {
    HelpLink,
    SettingsButton,
    SettingsCheckbox,
    SettingsField,
    SettingsRadioList,
    SettingsSelect,
    SettingsTextInput,
    SettingsTextarea,
    error_message,
} from "../settings_controls.tsx";

import type {RealmField} from "./realm_section_shared.tsx";
import {
    AdminOnlyBanner,
    GroupSettingField,
    Italicized,
    RealmSubsection,
    TimeLimitField,
    UpgradeBanner,
    create_group_field,
    create_input_field,
    create_picker_texts,
    create_realm_field,
    group_setting_param,
    italic_tag,
    new_pending_changes,
    request_from_changes,
    time_limit_input_schema,
    use_help_url,
    use_realm_permissions,
    use_realm_setting,
} from "./realm_section_shared.tsx";

// The realm_plan_type of a self-hosted server.
const SELF_HOSTED_PLAN_TYPE = 1;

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

// A select of a numeric setting.
function NumberSelect(props: {
    id: string;
    label: string;
    help_url?: string;
    field: RealmField<number>;
    options: readonly {value: string; label: string}[];
    disabled: boolean;
}): JSX.Element {
    return (
        <SettingsField
            label={props.label}
            for_id={props.id}
            {...(props.help_url !== undefined && {help_url: props.help_url})}
        >
            <SettingsSelect
                id={props.id}
                value={String(props.field.value())}
                options={props.options}
                disabled={props.disabled}
                on_change={(value) => {
                    props.field.set(Number.parseInt(value, 10));
                }}
            />
        </SettingsField>
    );
}

function BillingSettings(): JSX.Element {
    const permissions = use_realm_permissions();
    const help_url = use_help_url();
    const pending = new_pending_changes();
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
                    plan_type() === SELF_HOSTED_PLAN_TYPE
                        ? "https://zulip.com/help/self-hosted-billing"
                        : help_url("zulip-cloud-billing")
                }
                on_text_change={texts.on_text_change("can_manage_billing_group")}
            />
        </RealmSubsection>
    );
}

function AutomatedMessages(): JSX.Element {
    const {state} = use_app();
    const permissions = use_realm_permissions();
    const help_url = use_help_url();
    const pending = new_pending_changes();
    const can_edit = (): boolean => permissions.is_admin();
    const default_language = create_realm_field(pending, "default_language", z.string(), "en");
    const moderation_channel = create_realm_field(
        pending,
        "moderation_request_channel_id",
        z.number(),
        -1,
    );
    const new_channel_announcements = create_realm_field(
        pending,
        "new_stream_announcements_stream_id",
        z.number(),
        -1,
    );
    const signup_announcements = create_realm_field(
        pending,
        "signup_announcements_stream_id",
        z.number(),
        -1,
    );
    const update_announcements = create_realm_field(
        pending,
        "zulip_update_announcements_stream_id",
        z.number(),
        -1,
    );
    const channel_events = create_realm_field(
        pending,
        "send_channel_events_messages",
        z.boolean(),
        false,
    );
    const digest_enabled = create_realm_field(pending, "digest_emails_enabled", z.boolean(), false);
    const digest_weekday = create_realm_field(pending, "digest_weekday", z.number(), 0);
    const send_digest_emails = use_realm_setting("settings_send_digest_emails", z.boolean(), false);
    const channels = createMemo(() => [
        ...Object.values(state.channels),
        ...Object.values(state.unsubscribed_channels),
    ]);
    const channel_select = (
        id: string,
        label: string,
        field: RealmField<number>,
        private_only: boolean,
        url?: string,
    ): JSX.Element => (
        <SettingsField label={label} for_id={id} {...(url !== undefined && {help_url: url})}>
            <SettingsDropdown
                id={id}
                value={field.value()}
                options={announcement_channel_options(channels(), field.value(), private_only)}
                disabled={!can_edit()}
                on_change={field.set}
            />
        </SettingsField>
    );
    return (
        <RealmSubsection
            title={$t({defaultMessage: "Automated messages and emails"})}
            can_edit={can_edit()}
            pending={pending}
            build_request={() => request_from_changes(pending)}
        >
            <SettingsField
                label={$t({
                    defaultMessage: "Language for automated messages and invitation emails",
                })}
                for_id="id_realm_default_language"
                help_url={help_url("configure-organization-language")}
            >
                <SettingsDropdown
                    id="id_realm_default_language"
                    list_class="realm-language-list"
                    value={default_language.value()}
                    options={language_options().map((option) => ({
                        value: option.value,
                        name: option.label,
                    }))}
                    disabled={!can_edit()}
                    on_change={default_language.set}
                />
            </SettingsField>
            {channel_select(
                "id_realm_moderation_request_channel_id",
                $t({defaultMessage: "Moderation requests"}),
                moderation_channel,
                true,
                help_url("enable-moderation-requests"),
            )}
            {channel_select(
                "id_realm_new_stream_announcements_stream_id",
                $t({defaultMessage: "New channel announcements"}),
                new_channel_announcements,
                false,
            )}
            {channel_select(
                "id_realm_signup_announcements_stream_id",
                $t({defaultMessage: "New user announcements"}),
                signup_announcements,
                false,
            )}
            {channel_select(
                "id_realm_zulip_update_announcements_stream_id",
                $t({defaultMessage: "Zulip update announcements"}),
                update_announcements,
                false,
            )}
            <SettingsCheckbox
                label={$t({defaultMessage: "Send automated messages for channel events"})}
                help_url={help_url("configure-automated-notices#notices-about-channels")}
                checked={channel_events.value()}
                disabled={!can_edit()}
                on_change={channel_events.set}
            />
            <Show when={send_digest_emails()}>
                <SettingsCheckbox
                    label={$t({defaultMessage: "Send weekly digest emails to inactive users"})}
                    checked={digest_enabled.value()}
                    disabled={!can_edit()}
                    on_change={digest_enabled.set}
                />
            </Show>
            <Show when={digest_enabled.value()}>
                <NumberSelect
                    id="id_realm_digest_weekday"
                    label={$t({defaultMessage: "Day of the week to send digests"})}
                    field={digest_weekday}
                    options={digest_weekday_options()}
                    disabled={!can_edit()}
                />
            </Show>
        </RealmSubsection>
    );
}

function OnboardingSettings(): JSX.Element {
    const {state, account} = use_app();
    const permissions = use_realm_permissions();
    const help_url = use_help_url();
    const pending = new_pending_changes();
    const can_edit = (): boolean => permissions.is_admin();
    const avatar_source = create_realm_field(pending, "default_avatar_source", z.string(), "J");
    const custom_text = create_realm_field(pending, "welcome_message_custom_text", z.string(), "");
    const welcome_emails = create_realm_field(pending, "send_welcome_emails", z.boolean(), true);
    // Whether to send a custom message is not a setting of its own: an
    // empty text sends none.
    const custom_text_enabled = create_input_field(
        pending,
        "enable_welcome_message_custom_text",
        custom_text.server,
        (text) => text.length > 0,
        z.boolean(),
    );
    const [test_result, set_test_result] = createSignal<
        {kind: "sent"; message_id: number} | {kind: "error"; text: string}
    >();
    const welcome_bot_id = (): number | undefined =>
        Object.values(state.users).find((user) => user.email === "welcome-bot@zulip.com")?.user_id;

    const avatars = (source: string): JSX.Element => {
        const name = source === "J" ? "jdenticon" : "gravatar";
        return (
            <span class="realm-default-avatars">
                {[1, 2, 3, 4].map((number) => (
                    <img
                        class="realm-default-avatar"
                        src={`/static/images/${name}-${number}.png`}
                        alt=""
                    />
                ))}
            </span>
        );
    };

    return (
        <RealmSubsection
            title={$t({defaultMessage: "Onboarding"})}
            can_edit={can_edit()}
            pending={pending}
            build_request={() =>
                request_from_changes(pending, {
                    enable_welcome_message_custom_text: () => ({}),
                })
            }
        >
            <div class="settings-field">
                <div class="settings-field-label-row">
                    <span class="settings-field-label">
                        {$t({defaultMessage: "Default profile pictures for new users"})}
                    </span>
                    <HelpLink url={help_url("configure-default-profile-pictures")} />
                </div>
                <SettingsRadioList
                    label={$t({defaultMessage: "Default profile pictures for new users"})}
                    value={avatar_source.value()}
                    options={[
                        {value: "J", label: $t({defaultMessage: "Default"}), extra: avatars("J")},
                        {value: "G", label: $t({defaultMessage: "Gravatar"}), extra: avatars("G")},
                    ]}
                    disabled={!can_edit()}
                    on_change={avatar_source.set}
                />
            </div>
            <SettingsCheckbox
                label={$t({defaultMessage: "Send a custom Welcome Bot message to new users"})}
                checked={custom_text_enabled.input()}
                disabled={!can_edit()}
                on_change={(checked) => {
                    custom_text_enabled.set(checked);
                    if (!checked) {
                        custom_text.set("");
                    }
                }}
            />
            <Show when={custom_text_enabled.input()}>
                <div class="settings-field realm-welcome-message">
                    <div class="settings-field-label-row">
                        <label
                            class="settings-field-label"
                            for="id_realm_welcome_message_custom_text"
                        >
                            {$t({defaultMessage: "Message text"})}
                        </label>
                    </div>
                    <SettingsTextarea
                        id="id_realm_welcome_message_custom_text"
                        class="realm-welcome-message-input"
                        value={custom_text.value()}
                        maxlength={8000}
                        rows={4}
                        disabled={!can_edit()}
                        on_input={(text) => {
                            custom_text.set(text);
                            set_test_result(undefined);
                        }}
                    />
                    <div class="realm-welcome-message-buttons">
                        <SettingsButton
                            variant="neutral"
                            size="compact"
                            disabled={!can_edit() || custom_text.value().trim() === ""}
                            on_click={() => {
                                void (async () => {
                                    try {
                                        const message_id = await send_test_welcome_bot_message(
                                            account,
                                            custom_text.value().trim(),
                                        );
                                        set_test_result({kind: "sent", message_id});
                                    } catch (error) {
                                        set_test_result({
                                            kind: "error",
                                            text: error_message(error),
                                        });
                                    }
                                })();
                            }}
                        >
                            {$t({defaultMessage: "Send me a test message"})}
                        </SettingsButton>
                        <Show when={test_result()}>
                            {(result) => {
                                const current = result();
                                if (current.kind === "error") {
                                    return (
                                        <span
                                            class="realm-welcome-message-error"
                                            data-tooltip={current.text}
                                        >
                                            {$t({defaultMessage: "Error sending message"})}
                                        </span>
                                    );
                                }
                                const bot_id = welcome_bot_id();
                                return (
                                    <a
                                        class="realm-link-button realm-welcome-message-view"
                                        href={
                                            bot_id === undefined
                                                ? undefined
                                                : narrow_near_hash(
                                                      {kind: "dm", user_ids: [bot_id]},
                                                      current.message_id,
                                                      make_narrow_url_context(state),
                                                  )
                                        }
                                    >
                                        {$t({defaultMessage: "View message"})}
                                    </a>
                                );
                            }}
                        </Show>
                    </div>
                </div>
            </Show>
            <SettingsCheckbox
                label={$t({defaultMessage: "Send emails introducing Zulip to new users"})}
                checked={welcome_emails.value()}
                disabled={!can_edit()}
                on_change={welcome_emails.set}
            />
        </RealmSubsection>
    );
}

function NotificationsSecurity(): JSX.Element {
    const permissions = use_realm_permissions();
    const help_url = use_help_url();
    const pending = new_pending_changes();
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

const jitsi_input_schema = z.object({
    choice: z.enum(["server_default", "custom"]),
    custom: z.string(),
});

function ComposeSettings(): JSX.Element {
    const permissions = use_realm_permissions();
    const help_url = use_help_url();
    const pending = new_pending_changes();
    const can_edit = (): boolean => permissions.is_admin();
    const video_provider = create_realm_field(pending, "video_chat_provider", z.number(), 0);
    const providers = use_realm_setting(
        "realm_available_video_chat_providers",
        named_options_schema,
        {},
    );
    const jitsi_id = (): number | undefined => providers()["jitsi_meet"]?.id;
    const jitsi_server_url = use_realm_setting(
        "realm_jitsi_server_url",
        z.nullable(z.string()),
        null,
    );
    const server_jitsi_url = use_realm_setting(
        "server_jitsi_server_url",
        z.nullable(z.string()),
        null,
    );
    const jitsi = create_input_field(
        pending,
        "jitsi_server_url",
        jitsi_server_url,
        jitsi_server_input,
        jitsi_input_schema,
    );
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
    const empty_topic_name = use_realm_setting(
        "realm_empty_topic_display_name",
        z.string(),
        "general chat",
    );
    const shows_jitsi = (): boolean => video_provider.value() === jitsi_id();
    const jitsi_invalid = (): boolean =>
        shows_jitsi() && jitsi_server_param(jitsi.input()) === undefined;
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
            invalid={() =>
                jitsi_invalid()
                    ? $t({defaultMessage: "Cannot save invalid Jitsi server URL."})
                    : false
            }
            build_request={() =>
                request_from_changes(pending, {
                    jitsi_server_url() {
                        const param = jitsi_server_param(jitsi.input());
                        const unchanged =
                            JSON.stringify(jitsi.input()) === JSON.stringify(jitsi.server_input());
                        return param === undefined || unchanged ? {} : {jitsi_server_url: param};
                    },
                })
            }
        >
            <NumberSelect
                id="id_realm_video_chat_provider"
                label={$t({defaultMessage: "Call provider"})}
                help_url={help_url("configure-call-provider")}
                field={video_provider}
                options={named_id_options(providers())}
                disabled={!can_edit()}
            />
            <Show when={shows_jitsi()}>
                <JitsiServerField
                    input={jitsi.input()}
                    on_change={jitsi.set}
                    server_url={server_jitsi_url()}
                    help_url={help_url(
                        "configure-call-provider#use-a-self-hosted-instance-of-jitsi-meet",
                    )}
                    invalid={jitsi_invalid()}
                    disabled={!can_edit()}
                />
            </Show>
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
            <div class="settings-field">
                <div class="settings-field-label-row">
                    <label class="settings-field-label" for="id_realm_topics_policy">
                        <Italicized text={topics_policy_label()} />
                    </label>
                </div>
                <SettingsSelect
                    id="id_realm_topics_policy"
                    value={topics_policy.value()}
                    options={topics_policy_options(empty_topic_name())}
                    disabled={!can_edit()}
                    on_change={topics_policy.set}
                />
            </div>
        </RealmSubsection>
    );
}

// "Jitsi server URL": the server's default, or a custom URL typed
// below the select.
function JitsiServerField(props: {
    input: JitsiServerInput;
    on_change: (input: JitsiServerInput) => void;
    server_url: string | null;
    help_url: string;
    invalid: boolean;
    disabled: boolean;
}): JSX.Element {
    return (
        <div class="realm-dependent-field">
            <SettingsField
                label={$t({defaultMessage: "Jitsi server URL"})}
                for_id="id_realm_jitsi_server_url"
                help_url={props.help_url}
            >
                <SettingsSelect
                    id="id_realm_jitsi_server_url"
                    value={props.input.choice}
                    options={[
                        {
                            value: "server_default",
                            label:
                                props.server_url === null
                                    ? $t({defaultMessage: "Disabled"})
                                    : $t(
                                          {defaultMessage: "{server_jitsi_server_url} (default)"},
                                          {server_jitsi_server_url: props.server_url},
                                      ),
                        },
                        {value: "custom", label: $t({defaultMessage: "Custom URL"})},
                    ]}
                    disabled={props.disabled}
                    on_change={(choice) => {
                        props.on_change({
                            ...props.input,
                            choice: choice === "custom" ? "custom" : "server_default",
                        });
                    }}
                />
            </SettingsField>
            <Show when={props.input.choice === "custom"}>
                <SettingsField
                    label={$t({defaultMessage: "URL"})}
                    for_id="id_realm_jitsi_server_url_custom_input"
                >
                    <SettingsTextInput
                        id="id_realm_jitsi_server_url_custom_input"
                        class={props.invalid ? "realm-input-invalid" : ""}
                        type="url"
                        value={props.input.custom}
                        maxlength={200}
                        disabled={props.disabled}
                        on_input={(custom) => {
                            props.on_change({...props.input, custom});
                        }}
                    />
                </SettingsField>
            </Show>
        </div>
    );
}

const realm_playgrounds_schema = z.array(z.object({pygments_language: z.string()}));

function MessageFeedSettings(): JSX.Element {
    const permissions = use_realm_permissions();
    const pending = new_pending_changes();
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
    const playgrounds = use_realm_setting("realm_playgrounds", realm_playgrounds_schema, []);
    const language_choices = createMemo(() =>
        code_block_language_options(
            playgrounds().map((playground) => playground.pygments_language),
            Object.keys(pygments_data.langs),
        ),
    );
    return (
        <RealmSubsection
            title={$t({defaultMessage: "Message feed settings"})}
            can_edit={can_edit()}
            pending={pending}
            build_request={() => request_from_changes(pending)}
        >
            <SettingsField
                label={$t({defaultMessage: "Default language for code blocks"})}
                for_id="id_realm_default_code_block_language"
            >
                <SettingsDropdown
                    id="id_realm_default_code_block_language"
                    value={code_language.value()}
                    options={language_choices()}
                    disabled={!can_edit()}
                    on_change={code_language.set}
                />
            </SettingsField>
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
    const pending: PendingChanges = new_pending_changes();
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
