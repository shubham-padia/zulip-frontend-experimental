// The notifications form, shared by Personal settings > Notifications
// and by Organization settings > Default user settings, as
// zulip/zulip's web/templates/settings/notification_settings.hbs, with
// the behavior of web/src/settings_notifications.ts (Apache-2.0).

import "../settings_table.css";
import "./notifications_form.css";

import type {JSX} from "@solidjs/web";
import {For, Show, createMemo, createSignal, createUniqueId} from "solid-js";
import * as z from "zod/mini";

import type {SubscriptionPropertyChange} from "../../api/channels.ts";
import {update_subscription_properties} from "../../api/channels.ts";
import {HelpLink} from "../../controls/help_link.tsx";
import {$t} from "../../i18n.ts";
import {ChannelIcon, CloseIcon, HelpIcon} from "../../icons.tsx";
import {browser_notification_api} from "../../notifications/desktop_notifications.ts";
import {notification_sound_url} from "../../notifications/notification_sound.ts";
import {use_app} from "../../state/app_context.ts";
import type {Channel} from "../../state/types.ts";
import {$t_jsx} from "../../t_jsx.tsx";
import {BoundCheckbox, BoundSelect} from "../controls/bound_fields.tsx";
import {PreferenceIcon} from "../controls/preference_icons.tsx";
import {create_settings_binding} from "../controls/settings_binding.tsx";
import type {SettingsBinding} from "../controls/settings_binding.tsx";
import {SettingsDialog} from "../controls/settings_dialog.tsx";
import {SettingsDropdown} from "../controls/settings_dropdown.tsx";
import {
    SettingsBanner,
    SettingsButton,
    SettingsField,
    SettingsSelect,
    SettingsSubsection,
    SettingsTextInput,
} from "../settings_controls.tsx";
import {read_setting} from "../settings_data.ts";
import type {
    ChannelNotificationOverrides,
    ChannelNotificationSetting,
    NotificationColumn,
    SettingsSource,
} from "../user_settings_fields.ts";
import {
    audible_notification_settings,
    automatically_follow_or_unmute_topics_policy_options,
    channel_has_custom_notifications,
    channel_notification_overrides,
    channel_notification_settings,
    channel_receives_notifications,
    desktop_icon_count_display_options,
    disables_all_pm_mention_notifications,
    email_notifications_batching_period_options,
    followed_topic_notification_settings,
    general_channel_notification_setting,
    is_offered_batching_period,
    notification_columns,
    notification_rows,
    parse_batching_period_minutes,
    pm_mention_notification_settings,
    realm_name_in_email_notifications_policy_options,
    resolved_topic_notice_auto_read_policy_options,
    stream_notification_settings,
} from "../user_settings_fields.ts";

const MOBILE_HELP_URL =
    "/help/mobile-notifications#enabling-push-notifications-for-self-hosted-servers";

function use_realm_flag(name: string): () => boolean {
    const {state} = use_app();
    return () => read_setting(state.settings_data, name, z.boolean()) === true;
}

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

// Asks before an action, with a SettingsDialog; resolves to whether
// the user confirmed.
function create_confirmation(): {
    ask: () => Promise<boolean>;
    pending: () => ((confirmed: boolean) => void) | undefined;
} {
    const [pending, set_pending] = createSignal<((confirmed: boolean) => void) | undefined>(
        undefined,
    );
    return {
        ask: async () =>
            await new Promise<boolean>((resolve) => {
                set_pending(() => (confirmed: boolean) => {
                    set_pending(undefined);
                    resolve(confirmed);
                });
            }),
        pending,
    };
}

function column_label(column: NotificationColumn): string {
    switch (column) {
        case "visual":
            return $t({defaultMessage: "Visual"});
        case "audio":
            return $t({defaultMessage: "Audible"});
        case "mobile":
            return $t({defaultMessage: "Mobile"});
        case "email":
            return $t({defaultMessage: "Email"});
        default:
            return "@all";
    }
}

function NotificationTriggersSubsection(props: {source: SettingsSource}): JSX.Element {
    const binding = create_settings_binding(props.source, "triggers");
    const push_enabled = use_realm_flag("realm_push_notifications_enabled");
    const confirmation = create_confirmation();
    const id = createUniqueId();
    const column_id = (column: NotificationColumn): string => `${id}-${column}`;
    const is_on = (name: string): boolean => binding.value(name, z.boolean(), false);

    return (
        <SettingsSubsection
            title={$t({defaultMessage: "Notification triggers"})}
            status={
                <>
                    {binding.reset_button([
                        ...stream_notification_settings,
                        ...pm_mention_notification_settings,
                        ...followed_topic_notification_settings,
                    ])}
                    {binding.status()}
                </>
            }
        >
            <p class="settings-subsection-description">
                {$t({defaultMessage: "Configure how Zulip notifies you about new messages."})}
            </p>
            <div class="notification-table-wrapper">
                <table class="notification-table">
                    <thead>
                        <tr>
                            <td rowspan="2" class="notification-table-label-header" />
                            <th colspan="2" id={`${id}-desktop`}>
                                {$t({defaultMessage: "Desktop"})}
                            </th>
                            <th rowspan="2" id={column_id("mobile")}>
                                <span class="notification-table-header">
                                    <span
                                        class={{
                                            "notification-table-header-disabled": !push_enabled(),
                                        }}
                                        data-tooltip={
                                            push_enabled()
                                                ? undefined
                                                : $t({
                                                      defaultMessage:
                                                          "Mobile push notifications are not enabled on this server.",
                                                  })
                                        }
                                    >
                                        {column_label("mobile")}
                                    </span>
                                    <HelpLink url={MOBILE_HELP_URL} />
                                </span>
                            </th>
                            <th rowspan="2" id={column_id("email")}>
                                {column_label("email")}
                            </th>
                            <th rowspan="2" id={column_id("all_mentions")}>
                                <span class="notification-table-header">
                                    {column_label("all_mentions")}
                                    <span
                                        class="notification-table-info"
                                        data-tooltip={$t({
                                            defaultMessage:
                                                "Whether wildcard mentions like @all are treated as mentions for the purpose of notifications.",
                                        })}
                                    >
                                        <HelpIcon class="settings-help-icon" />
                                    </span>
                                </span>
                            </th>
                        </tr>
                        <tr>
                            <th id={column_id("visual")}>{column_label("visual")}</th>
                            <th id={column_id("audio")}>{column_label("audio")}</th>
                        </tr>
                    </thead>
                    <tbody>
                        <For each={notification_rows}>
                            {(row) => (
                                <tr class="notification-table-row">
                                    <td id={`${id}-${row.key}`} class="notification-table-label">
                                        <span class="notification-table-label-text">
                                            {row.label()}
                                            <Show when={row.help_url}>
                                                {(url) => <HelpLink url={url()} />}
                                            </Show>
                                        </span>
                                    </td>
                                    <For
                                        each={notification_columns.map((column, index) => ({
                                            column,
                                            setting: row.settings[index],
                                        }))}
                                    >
                                        {({column, setting}) => (
                                            <td class="notification-table-cell">
                                                <TableCheckbox
                                                    labelled_by={`${id}-${row.key} ${column_id(column)}`}
                                                    checked={
                                                        setting !== undefined && is_on(setting)
                                                    }
                                                    disabled={
                                                        setting === undefined ||
                                                        binding.read_only() ||
                                                        (column === "mobile" && !push_enabled())
                                                    }
                                                    on_change={async (checked) => {
                                                        if (setting === undefined) {
                                                            return false;
                                                        }
                                                        if (
                                                            binding.source === "user" &&
                                                            disables_all_pm_mention_notifications(
                                                                setting,
                                                                checked,
                                                                is_on,
                                                                push_enabled(),
                                                            ) &&
                                                            !(await confirmation.ask())
                                                        ) {
                                                            return false;
                                                        }
                                                        return await binding.set(setting, checked);
                                                    }}
                                                />
                                            </td>
                                        )}
                                    </For>
                                </tr>
                            )}
                        </For>
                    </tbody>
                    <Show when={binding.source === "user"}>
                        <ChannelNotificationRows binding={binding} column_id={column_id} />
                    </Show>
                </table>
            </div>
            <Show when={confirmation.pending()}>
                {(resolve) => (
                    <SettingsDialog
                        title={$t({defaultMessage: "Disable notifications?"})}
                        submit_label={$t({defaultMessage: "Confirm"})}
                        on_submit={async () => {
                            resolve()(true);
                            await Promise.resolve();
                        }}
                        on_close={() => {
                            resolve()(false);
                        }}
                    >
                        <p class="notifications-dialog-text">
                            {$t_jsx(
                                {
                                    defaultMessage:
                                        'You are about to disable all notifications for direct messages, @‑mentions and alerts, which may cause you to miss messages that require your timely attention. If you would like to temporarily disable all desktop notifications, consider <z-link>turning on "Do not disturb"</z-link> instead.',
                                },
                                {
                                    "z-link": (chunks) => (
                                        <a
                                            href="/help/do-not-disturb"
                                            target="_blank"
                                            rel="noopener noreferrer"
                                        >
                                            {chunks}
                                        </a>
                                    ),
                                },
                            )}
                        </p>
                        <p class="notifications-dialog-text">
                            {$t({defaultMessage: "Are you sure you want to continue?"})}
                        </p>
                    </SettingsDialog>
                )}
            </Show>
        </SettingsSubsection>
    );
}

// A checkbox of the notification triggers table. Its row and column
// headers name it. If on_change does not save, it goes back.
function TableCheckbox(props: {
    labelled_by: string;
    checked: boolean;
    disabled: boolean;
    on_change: (checked: boolean) => Promise<boolean>;
}): JSX.Element {
    return (
        <input
            type="checkbox"
            class="field-checkbox settings-checkbox-input notification-table-checkbox"
            aria-labelledby={props.labelled_by}
            checked={props.checked}
            disabled={props.disabled}
            onChange={(event) => {
                const input = event.currentTarget;
                const checked = input.checked;
                void (async () => {
                    if (!(await props.on_change(checked))) {
                        input.checked = props.checked;
                    }
                })();
            }}
        />
    );
}

// The checkboxes of one channel's row, disabled until the row has a
// channel.
function ChannelCheckboxCells(props: {
    channel: Channel | undefined;
    row_id: string;
    column_id: (column: NotificationColumn) => string;
    overrides: ChannelNotificationOverrides | undefined;
    user_setting: (name: string) => boolean;
    push_enabled: boolean;
    save: (change: SubscriptionPropertyChange) => Promise<boolean>;
}): JSX.Element {
    return (
        <For each={channel_notification_settings}>
            {(setting: ChannelNotificationSetting, index) => (
                <td class="notification-table-cell">
                    <TableCheckbox
                        labelled_by={`${props.row_id} ${props.column_id(notification_columns[index()] ?? "visual")}`}
                        checked={
                            props.channel !== undefined &&
                            channel_receives_notifications(
                                props.overrides,
                                setting,
                                props.user_setting,
                            )
                        }
                        disabled={
                            props.channel === undefined ||
                            (setting === "push_notifications" && !props.push_enabled)
                        }
                        on_change={async (checked) => {
                            const channel = props.channel;
                            if (channel === undefined) {
                                return false;
                            }
                            return props.save({
                                stream_id: channel.stream_id,
                                property: setting,
                                value: checked,
                            });
                        }}
                    />
                </td>
            )}
        </For>
    );
}

// The channels whose notifications differ from the user's settings,
// each with a row, and a row to customize another channel, as the
// web app's stream-specific-notify-table.
function ChannelNotificationRows(props: {
    binding: SettingsBinding;
    column_id: (column: NotificationColumn) => string;
}): JSX.Element {
    const {state, account} = use_app();
    const push_enabled = use_realm_flag("realm_push_notifications_enabled");
    const user_setting = (name: string): boolean => props.binding.value(name, z.boolean(), false);
    const overrides = createMemo(() => channel_notification_overrides(state.settings_data));
    const channels = createMemo(() =>
        Object.values(state.channels).toSorted((a, b) => a.name.localeCompare(b.name)),
    );
    const custom_channels = createMemo(() =>
        channels().filter((channel) =>
            channel_has_custom_notifications(overrides()[channel.stream_id], user_setting),
        ),
    );
    const [customizing, set_customizing] = createSignal<number | undefined>(undefined);
    const [resetting, set_resetting] = createSignal<Channel | undefined>(undefined);
    const customizable = (): Channel[] =>
        channels().filter((channel) => !custom_channels().includes(channel));
    const customize_text = (): string =>
        custom_channels().length > 0
            ? $t({defaultMessage: "Customize another channel"})
            : $t({defaultMessage: "Customize a channel"});

    const save = async (changes: SubscriptionPropertyChange[]): Promise<boolean> =>
        await props.binding.run(async () => {
            await update_subscription_properties(account, changes);
        });

    const save_channel_setting = async (change: SubscriptionPropertyChange): Promise<boolean> => {
        const saved = await save([change]);
        if (saved) {
            set_customizing(undefined);
        }
        return saved;
    };
    const customized_channel = (): Channel | undefined => {
        const stream_id = customizing();
        return stream_id === undefined ? undefined : state.channels[stream_id];
    };
    const customized_overrides = (): ChannelNotificationOverrides | undefined => {
        const stream_id = customizing();
        return stream_id === undefined ? undefined : overrides()[stream_id];
    };

    return (
        <>
            <Show when={custom_channels().length > 0}>
                <tbody class="notification-table-channels">
                    <For each={custom_channels()}>
                        {(channel) => {
                            const row_id = createUniqueId();
                            return (
                                <tr class="notification-table-row notification-table-channel-row">
                                    <td id={row_id} class="notification-table-label">
                                        <span class="notification-table-channel">
                                            <span
                                                class="notification-table-channel-icon"
                                                style={{color: channel.color}}
                                            >
                                                <ChannelIcon
                                                    channel={channel}
                                                    class="notification-table-channel-icon-svg"
                                                />
                                            </span>
                                            <span class="notification-table-channel-name">
                                                {channel.name}
                                            </span>
                                            <Show when={channel.is_muted}>
                                                <button
                                                    type="button"
                                                    class="notification-table-icon-button notification-table-unmute"
                                                    aria-label={$t({defaultMessage: "Unmute"})}
                                                    data-tooltip={$t({defaultMessage: "Unmute"})}
                                                    onClick={() => {
                                                        void save([
                                                            {
                                                                stream_id: channel.stream_id,
                                                                property: "is_muted",
                                                                value: false,
                                                            },
                                                        ]);
                                                    }}
                                                >
                                                    <PreferenceIcon
                                                        name="mute"
                                                        class="notification-table-icon"
                                                    />
                                                </button>
                                            </Show>
                                            <button
                                                type="button"
                                                class="notification-table-icon-button notification-table-reset"
                                                aria-label={$t({
                                                    defaultMessage:
                                                        "Reset to default notifications",
                                                })}
                                                data-tooltip={$t({
                                                    defaultMessage:
                                                        "Reset to default notifications",
                                                })}
                                                onClick={() => {
                                                    set_resetting(channel);
                                                }}
                                            >
                                                <PreferenceIcon
                                                    name="reset"
                                                    class="notification-table-icon"
                                                />
                                            </button>
                                        </span>
                                    </td>
                                    <ChannelCheckboxCells
                                        column_id={props.column_id}
                                        user_setting={user_setting}
                                        push_enabled={push_enabled()}
                                        save={save_channel_setting}
                                        channel={channel}
                                        row_id={row_id}
                                        overrides={overrides()[channel.stream_id]}
                                    />
                                </tr>
                            );
                        }}
                    </For>
                </tbody>
            </Show>
            <tbody class="notification-table-customize">
                <tr class="notification-table-row">
                    <td class="notification-table-label">
                        <SettingsDropdown
                            id={`${props.column_id("visual")}-customize`}
                            class="notification-table-customize-select"
                            label={customize_text()}
                            value={customizing()}
                            text_if_value_not_in_options={customize_text()}
                            no_options_text={$t({defaultMessage: "No channels to customize"})}
                            options={customizable().map((channel) => ({
                                value: channel.stream_id,
                                name: channel.name,
                                channel,
                            }))}
                            on_change={set_customizing}
                        />
                    </td>
                    <ChannelCheckboxCells
                        column_id={props.column_id}
                        user_setting={user_setting}
                        push_enabled={push_enabled()}
                        save={save_channel_setting}
                        channel={customized_channel()}
                        row_id={`${props.column_id("visual")}-customize`}
                        overrides={customized_overrides()}
                    />
                </tr>
            </tbody>
            <Show when={resetting()}>
                {(channel) => (
                    <SettingsDialog
                        title={$t({defaultMessage: "Reset to default notifications?"})}
                        submit_label={$t({defaultMessage: "Confirm"})}
                        on_submit={async () => {
                            const changes: SubscriptionPropertyChange[] = [
                                {
                                    stream_id: channel().stream_id,
                                    property: "is_muted",
                                    value: false,
                                },
                                ...channel_notification_settings.map((setting) => ({
                                    stream_id: channel().stream_id,
                                    property: setting,
                                    value: user_setting(
                                        general_channel_notification_setting[setting],
                                    ),
                                })),
                            ];
                            await update_subscription_properties(account, changes);
                        }}
                        on_close={() => {
                            set_resetting(undefined);
                        }}
                    >
                        <p class="notifications-dialog-text">
                            {$t_jsx(
                                {
                                    defaultMessage:
                                        "Are you sure you want to reset notifications for <z-stream></z-stream>?",
                                },
                                {
                                    "z-stream": () => (
                                        <strong class="notifications-dialog-channel">
                                            {channel().name}
                                        </strong>
                                    ),
                                },
                            )}
                        </p>
                    </SettingsDialog>
                )}
            </Show>
        </>
    );
}

function TopicNotificationsSubsection(props: {source: SettingsSource}): JSX.Element {
    const binding = create_settings_binding(props.source, "topic_notifications");
    const help_link = (url: string) => (chunks: JSX.Element[]) => (
        <a href={url} target="_blank" rel="noopener noreferrer">
            {chunks}
        </a>
    );
    return (
        <SettingsSubsection
            title={$t({defaultMessage: "Topic notifications"})}
            help_url="/help/topic-notifications"
            status={binding.status()}
        >
            <p class="settings-subsection-description">
                {$t_jsx(
                    {
                        defaultMessage:
                            "You will automatically follow topics that you have configured to both <z-follow>follow</z-follow> and <z-unmute>unmute</z-unmute>.",
                    },
                    {
                        "z-follow": help_link("/help/follow-a-topic"),
                        "z-unmute": help_link("/help/mute-a-topic"),
                    },
                )}
            </p>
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
                            <button
                                type="button"
                                class="notifications-settings-banner-close"
                                aria-label={$t({defaultMessage: "Close"})}
                                onClick={() => {
                                    set_banner_closed(true);
                                }}
                            >
                                <CloseIcon class="notifications-settings-banner-close-icon" />
                            </button>
                        </div>
                    </SettingsBanner>
                </Show>
                <Show when={permission() === "granted"}>
                    <div class="notifications-test-button">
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
                <button
                    type="button"
                    class="notifications-play-sound"
                    aria-label={$t({defaultMessage: "Play sound"})}
                    data-tooltip={$t({defaultMessage: "Play sound"})}
                    disabled={binding.read_only() || !sound_enabled() || sound() === "none"}
                    onClick={() => {
                        play_sound(sound());
                    }}
                >
                    <PreferenceIcon name="play-circle" class="notifications-play-sound-icon" />
                </button>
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
    const push_enabled = use_realm_flag("realm_push_notifications_enabled");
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
    const content_allowed = use_realm_flag("realm_message_content_allowed_in_email_notifications");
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
    const digest_enabled = use_realm_flag("realm_digest_emails_enabled");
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
