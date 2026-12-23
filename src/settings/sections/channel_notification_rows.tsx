// The channels of the notification triggers table, as zulip/zulip's
// web/templates/settings/stream_specific_notification_row.hbs
// (Apache-2.0).

import "./notifications_form.css";

import type {JSX} from "@solidjs/web";
import {For, Show, createMemo, createSignal, createUniqueId} from "solid-js";
import * as z from "zod/mini";

import type {SubscriptionPropertyChange} from "../../api/channels.ts";
import {update_subscription_properties} from "../../api/channels.ts";
import {IconButton} from "../../controls/icon_button.tsx";
import {$t} from "../../i18n.ts";
import {ChannelIcon} from "../../icons.tsx";
import {use_app} from "../../state/app_context.ts";
import type {Channel} from "../../state/types.ts";
import {$t_jsx} from "../../t_jsx.tsx";
import {strcmp} from "../../util.ts";
import {PreferenceIcon} from "../controls/preference_icons.tsx";
import type {SettingsBinding} from "../controls/settings_binding.tsx";
import {SettingsDialog} from "../controls/settings_dialog.tsx";
import {SettingsDropdown} from "../controls/settings_dropdown.tsx";
import type {
    ChannelNotificationOverrides,
    ChannelNotificationSetting,
    NotificationColumn,
} from "../user_settings_fields.ts";
import {
    channel_has_custom_notifications,
    channel_notification_overrides,
    channel_notification_settings,
    channel_receives_notifications,
    general_channel_notification_setting,
    notification_columns,
} from "../user_settings_fields.ts";

import {TableCheckbox} from "./notification_table_checkbox.tsx";
import {use_realm_setting} from "./realm_section_shared.tsx";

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
export function ChannelNotificationRows(props: {
    binding: SettingsBinding;
    column_id: (column: NotificationColumn) => string;
}): JSX.Element {
    const {state, account} = use_app();
    const push_enabled = use_realm_setting("realm_push_notifications_enabled", z.boolean(), false);
    const user_setting = (name: string): boolean => props.binding.value(name, z.boolean(), false);
    const overrides = createMemo(() => channel_notification_overrides(state.settings_data));
    const channels = createMemo(() =>
        Object.values(state.channels).toSorted((a, b) => strcmp(a.name, b.name)),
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
                <tbody>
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
                                                <IconButton
                                                    class="notification-table-unmute"
                                                    label={$t({defaultMessage: "Unmute"})}
                                                    icon={(icon) => (
                                                        <PreferenceIcon
                                                            name="mute"
                                                            class={icon.class}
                                                        />
                                                    )}
                                                    size="small"
                                                    onClick={() => {
                                                        void save([
                                                            {
                                                                stream_id: channel.stream_id,
                                                                property: "is_muted",
                                                                value: false,
                                                            },
                                                        ]);
                                                    }}
                                                />
                                            </Show>
                                            <IconButton
                                                class="notification-table-reset"
                                                label={$t({
                                                    defaultMessage:
                                                        "Reset to default notifications",
                                                })}
                                                icon={(icon) => (
                                                    <PreferenceIcon
                                                        name="reset"
                                                        class={icon.class}
                                                    />
                                                )}
                                                size="small"
                                                onClick={() => {
                                                    set_resetting(channel);
                                                }}
                                            />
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
                                    "z-stream": () => <strong>{channel().name}</strong>,
                                },
                            )}
                        </p>
                    </SettingsDialog>
                )}
            </Show>
        </>
    );
}
