// The channels of the notification triggers table, as zulip/zulip's
// web/templates/settings/stream_specific_notification_row.hbs
// (Apache-2.0).

import "./notifications_form.css";

import type {JSX} from "@solidjs/web";
import {For, Show, createMemo, createSignal, createUniqueId, flush} from "solid-js";
import * as z from "zod/mini";

import type {SubscriptionPropertyChange} from "../../api/channels.ts";
import {update_subscription_properties} from "../../api/channels.ts";
import {vivid_channel_color} from "../../channel_color.ts";
import {IconButton} from "../../controls/icon_button.tsx";
import {$t} from "../../i18n.ts";
import {ChannelIcon} from "../../icons.tsx";
import {use_app} from "../../state/app_context.ts";
import {
    generalize_stream_notification_setting,
    has_own_notification_settings,
    receives_notifications,
    stream_specific_notification_settings,
} from "../../state/channel_notifications.ts";
import type {AppState, Channel} from "../../state/types.ts";
import {$t_jsx} from "../../t_jsx.tsx";
import {strcmp} from "../../util.ts";
import {PreferenceIcon} from "../controls/preference_icons.tsx";
import type {SettingsBinding} from "../controls/settings_binding.tsx";
import {SettingsDialog} from "../controls/settings_dialog.tsx";
import {SettingsDropdown} from "../controls/settings_dropdown.tsx";
import type {NotificationColumn} from "../user_settings_fields.ts";
import {notification_columns} from "../user_settings_fields.ts";

import {NotificationTableCell, push_unavailable_text} from "./notification_table_cell.tsx";
import {use_realm_setting} from "./realm_section_shared.tsx";

// The channels that have a row: those whose settings differ, and those
// that the user chose to customize since the page opened.
export function channels_with_row(state: AppState, chosen: ReadonlySet<number>): Channel[] {
    return Object.values(state.channels)
        .filter(
            (channel) =>
                chosen.has(channel.stream_id) || has_own_notification_settings(channel, state),
        )
        .toSorted((a, b) => strcmp(a.name, b.name));
}

export function channel_row_id(table_id: string, stream_id: number): string {
    return `${table_id}-channel-${stream_id}`;
}

function ChannelLabel(props: {
    channel: Channel;
    label_id: string;
    on_unmute: () => void;
    on_reset: () => void;
}): JSX.Element {
    const {state} = use_app();
    return (
        <span class="notification-table-channel">
            <span
                class="notification-table-channel-icon"
                style={{"--color-channel": vivid_channel_color(props.channel.color)}}
            >
                <ChannelIcon channel={props.channel} class="channel-sign" />
            </span>
            <span class="notification-table-channel-content">
                <span class="notification-table-channel-text">
                    <span id={props.label_id} dir="auto" class="notification-table-channel-name">
                        {props.channel.name}
                    </span>
                    <span class="notification-table-description">
                        {has_own_notification_settings(props.channel, state)
                            ? $t({defaultMessage: "Has its own settings"})
                            : $t({defaultMessage: "Same as other channels"})}
                    </span>
                </span>
                <Show when={props.channel.is_muted}>
                    <IconButton
                        class="notification-table-unmute"
                        label={$t({defaultMessage: "Unmute"})}
                        icon={(icon) => <PreferenceIcon name="mute" class={icon.class} />}
                        size="small"
                        onClick={() => {
                            props.on_unmute();
                        }}
                    />
                </Show>
                <IconButton
                    class="notification-table-reset"
                    label={$t({defaultMessage: "Reset to default notifications"})}
                    icon={(icon) => <PreferenceIcon name="reset" class={icon.class} />}
                    size="small"
                    onClick={() => {
                        props.on_reset();
                    }}
                />
            </span>
        </span>
    );
}

// A row for each channel that notifies in its own way.
export function ChannelNotificationRows(props: {
    binding: SettingsBinding;
    table_id: string;
    columns: readonly NotificationColumn[];
    column_id: (column: NotificationColumn) => string;
    channels: readonly Channel[];
    on_change_all_mentions: () => void;
    // After a reset, when the channel needs no row.
    on_remove: (channel: Channel) => void;
    // After a reset that took away the row, and the button in it.
    on_focus_lost: () => void;
}): JSX.Element {
    const {state, account} = use_app();
    const push_enabled = use_realm_setting("realm_push_notifications_enabled", z.boolean(), false);
    const [resetting, set_resetting] = createSignal<Channel | undefined>(undefined);
    const settings = createMemo(() =>
        stream_specific_notification_settings.flatMap((setting, index) => {
            const column = notification_columns[index];
            return column !== undefined && props.columns.includes(column) ? {setting, column} : [];
        }),
    );

    const save = async (change: SubscriptionPropertyChange): Promise<boolean> =>
        await props.binding.run(async () => {
            await update_subscription_properties(account, [change]);
        });

    return (
        <>
            <Show when={props.channels.length > 0}>
                <tbody>
                    <For each={props.channels} keyed={(channel) => channel.stream_id}>
                        {(channel) => {
                            const label_id = createUniqueId();
                            return (
                                <tr
                                    id={channel_row_id(props.table_id, channel().stream_id)}
                                    class="notification-table-row notification-table-channel-row"
                                >
                                    <td class="notification-table-label">
                                        <ChannelLabel
                                            channel={channel()}
                                            label_id={label_id}
                                            on_unmute={() => {
                                                void save({
                                                    stream_id: channel().stream_id,
                                                    property: "is_muted",
                                                    value: false,
                                                });
                                            }}
                                            on_reset={() => {
                                                if (
                                                    has_own_notification_settings(channel(), state)
                                                ) {
                                                    set_resetting(channel());
                                                } else {
                                                    props.on_remove(channel());
                                                }
                                            }}
                                        />
                                    </td>
                                    <For each={settings()} keyed={(cell) => cell.column}>
                                        {(cell) => (
                                            <NotificationTableCell
                                                labelled_by={`${label_id} ${props.column_id(cell().column)}`}
                                                checked={receives_notifications(
                                                    channel().stream_id,
                                                    cell().setting,
                                                    state,
                                                )}
                                                disabled={false}
                                                unavailable={
                                                    cell().column === "mobile" &&
                                                    !push_enabled() &&
                                                    push_unavailable_text()
                                                }
                                                on_change={async (checked) => {
                                                    if (cell().column === "all_mentions") {
                                                        props.on_change_all_mentions();
                                                    }
                                                    return save({
                                                        stream_id: channel().stream_id,
                                                        property: cell().setting,
                                                        value: checked,
                                                    });
                                                }}
                                            />
                                        )}
                                    </For>
                                </tr>
                            );
                        }}
                    </For>
                </tbody>
            </Show>
            <Show when={resetting()}>
                {(channel) => (
                    <SettingsDialog
                        title={$t({defaultMessage: "Reset to default notifications?"})}
                        submit_label={$t({defaultMessage: "Confirm"})}
                        on_submit={async () => {
                            const reset_channel = channel();
                            const changes: SubscriptionPropertyChange[] = [
                                {
                                    stream_id: reset_channel.stream_id,
                                    property: "is_muted",
                                    value: false,
                                },
                                ...stream_specific_notification_settings.map((setting) => ({
                                    stream_id: reset_channel.stream_id,
                                    property: setting,
                                    value: state.user_settings[
                                        generalize_stream_notification_setting[setting]
                                    ],
                                })),
                            ];
                            await update_subscription_properties(account, changes);
                            props.on_remove(reset_channel);
                        }}
                        on_close={() => {
                            set_resetting(undefined);
                            flush();
                            if (document.activeElement === document.body) {
                                props.on_focus_lost();
                            }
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

// Gives another channel a row of its own.
export function CustomizeChannelButton(props: {
    // The channels that have a row.
    channels: readonly Channel[];
    on_choose: (stream_id: number) => void;
}): JSX.Element {
    const {state} = use_app();
    const text = (): string =>
        props.channels.length > 0
            ? $t({defaultMessage: "Customize another channel"})
            : $t({defaultMessage: "Customize a channel"});
    const options = createMemo(() => {
        const listed = new Set(props.channels.map((channel) => channel.stream_id));
        return Object.values(state.channels)
            .filter((channel) => !listed.has(channel.stream_id))
            .toSorted((a, b) => strcmp(a.name, b.name))
            .map((channel) => ({value: channel.stream_id, name: channel.name, channel}));
    });
    return (
        <SettingsDropdown
            class="notification-table-customize"
            adds_to_list
            label={text()}
            value={undefined}
            text_if_value_not_in_options={text()}
            no_options_text={$t({defaultMessage: "No channels to customize"})}
            options={options()}
            on_change={props.on_choose}
        />
    );
}
