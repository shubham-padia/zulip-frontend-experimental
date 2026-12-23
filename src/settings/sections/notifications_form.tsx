// The notifications form, shared by Personal settings > Notifications
// and by Organization settings > Default user settings, as
// zulip/zulip's web/templates/settings/notification_settings.hbs, with
// the behavior of web/src/settings_notifications.ts (Apache-2.0).

import "../settings_table.css";
import "../../controls/text_link.css";
import "./notifications_form.css";
import type {JSX} from "@solidjs/web";
import {Show, createSignal, createUniqueId} from "solid-js";
import * as z from "zod/mini";

import {IconButton} from "../../controls/icon_button.tsx";
import {$t} from "../../i18n.ts";
import {CloseIcon} from "../../icons.tsx";
import {browser_notification_api} from "../../notifications/desktop_notifications.ts";
import {notification_sound_url} from "../../notifications/notification_sound.ts";
import {use_app} from "../../state/app_context.ts";
import {$t_jsx} from "../../t_jsx.tsx";
import {BoundCheckbox, BoundSelect} from "../controls/bound_fields.tsx";
import {PreferenceIcon} from "../controls/preference_icons.tsx";
import {create_settings_binding} from "../controls/settings_binding.tsx";
import type {SettingsBinding} from "../controls/settings_binding.tsx";
import {
    SettingsBanner,
    SettingsButton,
    SettingsField,
    SettingsSelect,
    SettingsSubsection,
    SettingsTextInput,
} from "../settings_controls.tsx";
import {read_setting} from "../settings_data.ts";
import type {SettingsSource} from "../user_settings_fields.ts";
import {
    audible_notification_settings,
    automatically_follow_or_unmute_topics_policy_options,
    desktop_icon_count_display_options,
    email_notifications_batching_period_options,
    is_offered_batching_period,
    parse_batching_period_minutes,
    realm_name_in_email_notifications_policy_options,
    resolved_topic_notice_auto_read_policy_options,
} from "../user_settings_fields.ts";

import {MOBILE_HELP_URL, NotificationTriggersSubsection} from "./notification_triggers.tsx";
import {use_realm_setting} from "./realm_section_shared.tsx";

export function NotificationsForm(props: {source: SettingsSource}): JSX.Element {
    return (
        <div class="notifications-form">
            <NotificationTriggersSubsection source={props.source} />
            <TopicNotificationsSubsection source={props.source} />
            <DesktopNotificationsSubsection source={props.source} />
            <MobileNotificationsSubsection source={props.source} />
            <EmailNotificationsSubsection source={props.source} />
            <OtherEmailsSubsection source={props.source} />
        </div>
    );
}

function TopicNotificationsSubsection(props: {source: SettingsSource}): JSX.Element {
    const binding = create_settings_binding(props.source, "topic_notifications");
    const help_link = (url: string) => (chunks: JSX.Element[]) => (
        <a class="text-link" href={url} target="_blank" rel="noopener noreferrer">
            {chunks}
        </a>
    );
    return (
        <SettingsSubsection
            title={$t({defaultMessage: "Topic notifications"})}
            help_url="/help/topic-notifications"
            status={binding.status()}
            description={$t_jsx(
                {
                    defaultMessage:
                        "You will automatically follow topics that you have configured to both <z-follow>follow</z-follow> and <z-unmute>unmute</z-unmute>.",
                },
                {
                    "z-follow": help_link("/help/follow-a-topic"),
                    "z-unmute": help_link("/help/mute-a-topic"),
                },
            )}
        >
            <BoundSelect
                binding={binding}
                name="automatically_follow_topics_policy"
                label={$t({
                    defaultMessage: "Automatically follow topics based on my participation",
                })}
                help_url="/help/follow-a-topic"
                options={automatically_follow_or_unmute_topics_policy_options()}
            />
            <BoundCheckbox
                binding={binding}
                name="automatically_follow_topics_where_mentioned"
                label={$t({defaultMessage: "Automatically follow topics where I'm mentioned"})}
            />
            <BoundSelect
                binding={binding}
                name="automatically_unmute_topics_in_muted_streams_policy"
                label={$t({defaultMessage: "Automatically unmute topics in muted channels"})}
                help_url="/help/mute-a-topic"
                options={automatically_follow_or_unmute_topics_policy_options()}
            />
            <BoundSelect
                binding={binding}
                name="resolved_topic_notice_auto_read_policy"
                label={$t({defaultMessage: "Automatically mark resolved topic notices as read"})}
                options={resolved_topic_notice_auto_read_policy_options()}
            />
        </SettingsSubsection>
    );
}

function play_sound(sound: string): void {
    const audio = new Audio();
    audio.src = notification_sound_url(
        sound,
        audio.canPlayType("audio/ogg") !== "" ? "ogg" : "mp3",
    );
    void (async () => {
        try {
            await audio.play();
        } catch {
            // The browser may refuse to play, which is not worth an
            // error.
        }
    })();
}

function DesktopNotificationsSubsection(props: {source: SettingsSource}): JSX.Element {
    const {state} = use_app();
    const binding = create_settings_binding(props.source, "desktop_notifications");
    const notification_api = browser_notification_api();
    const [permission, set_permission] = createSignal(notification_api?.permission());
    const [banner_closed, set_banner_closed] = createSignal(false);
    const sound = (): string => binding.value("notification_sound", z.string(), "zulip");
    const sounds = (): string[] =>
        read_setting(
            state.settings_data,
            props.source === "user" ? "user_settings" : "realm_user_settings_defaults",
            z.object({available_notification_sounds: z.array(z.string())}),
        )?.available_notification_sounds ?? [];
    const sound_enabled = (): boolean =>
        audible_notification_settings.some((name) => binding.value(name, z.boolean(), false));

    return (
        <SettingsSubsection
            title={$t({defaultMessage: "Desktop message notifications"})}
            help_url="/help/desktop-notifications"
            status={binding.status()}
        >
            <Show when={props.source === "user"}>
                <Show
                    when={
                        notification_api !== undefined &&
                        permission() !== "granted" &&
                        !banner_closed()
                    }
                >
                    <SettingsBanner variant="warning">
                        <div class="notifications-settings-banner">
                            <span class="notifications-settings-banner-text">
                                {$t({
                                    defaultMessage:
                                        "Zulip needs your permission to enable desktop notifications.",
                                })}
                            </span>
                            <button
                                type="button"
                                class="notifications-settings-banner-button"
                                onClick={() => {
                                    void (async () => {
                                        const result = await notification_api?.request_permission();
                                        set_permission(result);
                                        if (result === "denied") {
                                            window.open(
                                                "/help/desktop-notifications#check-platform-settings",
                                                "_blank",
                                                "noopener,noreferrer",
                                            );
                                        }
                                    })();
                                }}
                            >
                                {$t({defaultMessage: "Enable notifications"})}
                            </button>
                            <IconButton
                                label={$t({defaultMessage: "Close"})}
                                tooltip={false}
                                icon={CloseIcon}
                                onClick={() => {
                                    set_banner_closed(true);
                                }}
                            />
                        </div>
                    </SettingsBanner>
                </Show>
                <Show when={permission() === "granted"}>
                    <div>
                        <SettingsButton
                            variant="neutral"
                            on_click={() => {
                                const notification = notification_api?.create(
                                    $t({defaultMessage: "Notification Bot"}),
                                    {
                                        body: $t({
                                            defaultMessage:
                                                "This is a test notification from Zulip.",
                                        }),
                                    },
                                );
                                notification?.addEventListener("click", () => {
                                    notification.close();
                                    window.focus();
                                });
                                if (sound_enabled() && sound() !== "none") {
                                    play_sound(sound());
                                }
                            }}
                        >
                            {$t({defaultMessage: "Send a test notification"})}
                        </SettingsButton>
                    </div>
                </Show>
            </Show>
            <BoundCheckbox
                binding={binding}
                name="pm_content_in_desktop_notifications"
                label={$t({
                    defaultMessage: "Include content of direct messages in desktop notifications",
                })}
            />
            <BoundSelect
                binding={binding}
                name="notification_sound"
                label={$t({defaultMessage: "Notification sound"})}
                disabled={!sound_enabled()}
                class={sound_enabled() ? "" : "notifications-sound-disabled"}
                options={[
                    {value: "none", label: $t({defaultMessage: "None"})},
                    ...sounds().map((name) => ({
                        value: name,
                        // Sound names are not translated; the web
                        // app shows them capitalized.
                        label: name.charAt(0).toUpperCase() + name.slice(1),
                    })),
                ]}
            >
                <IconButton
                    label={$t({defaultMessage: "Play sound"})}
                    icon={(icon) => <PreferenceIcon name="play-circle" class={icon.class} />}
                    size="large"
                    disabled={binding.read_only() || !sound_enabled() || sound() === "none"}
                    onClick={() => {
                        play_sound(sound());
                    }}
                />
            </BoundSelect>
            <BoundSelect
                binding={binding}
                name="desktop_icon_count_display"
                label={$t({
                    defaultMessage:
                        "Unread count badge (appears in desktop sidebar and browser tab)",
                })}
                options={desktop_icon_count_display_options()}
            />
        </SettingsSubsection>
    );
}

function MobileNotificationsSubsection(props: {source: SettingsSource}): JSX.Element {
    const binding = create_settings_binding(props.source, "mobile_notifications");
    const push_enabled = use_realm_setting("realm_push_notifications_enabled", z.boolean(), false);
    return (
        <SettingsSubsection
            title={$t({defaultMessage: "Mobile message notifications"})}
            help_url="/help/mobile-notifications"
            status={binding.status()}
        >
            <Show when={!push_enabled()}>
                <SettingsBanner variant="warning">
                    <div class="notifications-settings-banner">
                        <span class="notifications-settings-banner-text">
                            {$t({
                                defaultMessage:
                                    "Mobile push notifications are not enabled on this server.",
                            })}
                        </span>
                        <a
                            class="notifications-settings-banner-link"
                            href={MOBILE_HELP_URL}
                            target="_blank"
                            rel="noopener noreferrer"
                        >
                            {$t({defaultMessage: "Learn more"})}
                        </a>
                    </div>
                </SettingsBanner>
            </Show>
            <BoundCheckbox
                binding={binding}
                name="enable_online_push_notifications"
                disabled={!push_enabled()}
                label={
                    props.source === "user"
                        ? $t({defaultMessage: "Send mobile notifications even if I'm online"})
                        : $t({defaultMessage: "Send mobile notifications even if user is online"})
                }
            />
        </SettingsSubsection>
    );
}

function EmailBatchingField(props: {binding: SettingsBinding}): JSX.Element {
    const id = createUniqueId();
    const minutes_id = createUniqueId();
    const name = "email_notifications_batching_period_seconds";
    const [custom_chosen, set_custom_chosen] = createSignal(false);
    const seconds = (): number => props.binding.value(name, z.number(), 120);
    const show_custom = (): boolean => custom_chosen() || !is_offered_batching_period(seconds());
    return (
        <SettingsField
            label={$t({defaultMessage: "Delay before sending message notification emails"})}
            for_id={id}
            label_extra={props.binding.reset_button([name])}
        >
            <SettingsSelect
                id={id}
                value={show_custom() ? "custom_period" : String(seconds())}
                disabled={props.binding.read_only()}
                options={[
                    ...email_notifications_batching_period_options().map((option) => ({
                        value: String(option.value),
                        label: option.label,
                    })),
                    {value: "custom_period", label: $t({defaultMessage: "Custom"})},
                ]}
                on_change={(value) => {
                    if (value === "custom_period") {
                        set_custom_chosen(true);
                        return;
                    }
                    set_custom_chosen(false);
                    void props.binding.set(name, Number(value));
                }}
            />
            <Show when={show_custom()}>
                <div class="notifications-custom-period">
                    <label class="notifications-custom-period-label" for={minutes_id}>
                        {$t({defaultMessage: "Delay period (minutes)"})}
                    </label>
                    <SettingsTextInput
                        id={minutes_id}
                        class="notifications-custom-period-input"
                        value={String(seconds() / 60)}
                        disabled={props.binding.read_only()}
                        on_input={() => undefined}
                        on_change={(text) => {
                            const new_seconds = parse_batching_period_minutes(text);
                            if (new_seconds === undefined) {
                                return;
                            }
                            void props.binding.set(name, new_seconds);
                        }}
                    />
                </div>
            </Show>
        </SettingsField>
    );
}

function EmailNotificationsSubsection(props: {source: SettingsSource}): JSX.Element {
    const binding = create_settings_binding(props.source, "email_notifications");
    const content_allowed = use_realm_setting(
        "realm_message_content_allowed_in_email_notifications",
        z.boolean(),
        false,
    );
    return (
        <SettingsSubsection
            title={$t({defaultMessage: "Email message notifications"})}
            help_url="/help/email-notifications"
            status={binding.status()}
        >
            <EmailBatchingField binding={binding} />
            <BoundSelect
                binding={binding}
                name="realm_name_in_email_notifications_policy"
                label={$t({
                    defaultMessage:
                        "Include organization name in subject of message notification emails",
                })}
                options={realm_name_in_email_notifications_policy_options()}
            />
            <BoundCheckbox
                binding={binding}
                name="message_content_in_email_notifications"
                disabled={!content_allowed()}
                disabled_reason={$t({
                    defaultMessage:
                        "Including message content in message notification emails is not allowed in this organization.",
                })}
                label={$t({
                    defaultMessage: "Include message content in message notification emails",
                })}
            />
        </SettingsSubsection>
    );
}

function OtherEmailsSubsection(props: {source: SettingsSource}): JSX.Element {
    const {state} = use_app();
    const binding = create_settings_binding(props.source, "other_emails");
    const digest_enabled = use_realm_setting("realm_digest_emails_enabled", z.boolean(), false);
    // The newsletter is Zulip Cloud's, and needs an email address:
    // an owner of a demo organization may have none yet.
    const show_marketing = (): boolean =>
        state.page_params.corporate_enabled &&
        read_setting(state.settings_data, "delivery_email", z.string()) !== "";
    return (
        <Show when={props.source === "user" || digest_enabled()}>
            <SettingsSubsection
                title={$t({defaultMessage: "Other emails"})}
                status={binding.status()}
            >
                <Show when={digest_enabled()}>
                    <BoundCheckbox
                        binding={binding}
                        name="enable_digest_emails"
                        label={
                            props.source === "user"
                                ? $t({defaultMessage: "Send digest emails when I'm away"})
                                : $t({defaultMessage: "Send digest emails when user is away"})
                        }
                    />
                </Show>
                {/* The organization has no defaults for these. */}
                <Show when={props.source === "user"}>
                    <BoundCheckbox
                        binding={binding}
                        name="enable_login_emails"
                        label={$t({
                            defaultMessage: "Send email notifications for new logins to my account",
                        })}
                    />
                    <Show when={show_marketing()}>
                        <BoundCheckbox
                            binding={binding}
                            name="enable_marketing_emails"
                            label={$t({
                                defaultMessage:
                                    "Send me Zulip's low-traffic newsletter (a few emails a year)",
                            })}
                        />
                    </Show>
                </Show>
            </SettingsSubsection>
        </Show>
    );
}
